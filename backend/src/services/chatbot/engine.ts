import type { InputMode, Language, Patient } from '@prisma/client';
import { prisma } from '../../db.js';
import { getProvider, getFallbackProvider } from '../llm/index.js';
import { tools, toolByName, type Card, type ToolContext } from './tools.js';
import { detectLanguage, EMERGENCY_TEXT, hasDangerSigns } from './safety.js';
import { getSettings } from '../../lib/settings.js';
import { todayStr } from '../../lib/dates.js';

export type ChatAction =
  | { type: 'free_days'; doctorId: number }
  | { type: 'propose'; sessionId: number; appointmentNo?: number }
  | { type: 'opd' };

const ACTION_TEXT = {
  free_days: { en: 'Here are the next free days. Pick a day and a time:', si: 'ඊළඟ නිදහස් දින මෙන්න. දිනයක් සහ වේලාවක් තෝරන්න:', ta: 'அடுத்த கிடைக்கும் நாட்கள். நாள் மற்றும் நேரத்தைத் தேர்ந்தெடுக்கவும்:' },
  propose: { en: 'Please check and confirm your booking:', si: 'කරුණාකර ඔබගේ වෙන්කිරීම පරීක්ෂා කර තහවුරු කරන්න:', ta: 'உங்கள் முன்பதிவைச் சரிபார்த்து உறுதிப்படுத்தவும்:' },
  error: { en: 'Sorry, that time is no longer available. Please pick another.', si: 'සමාවන්න, එම වේලාව දැන් නැත. වෙනත් එකක් තෝරන්න.', ta: 'மன்னிக்கவும், அந்த நேரம் இப்போது இல்லை. வேறொன்றைத் தேர்ந்தெடுக்கவும்.' },
  opd: { en: 'Here is the OPD queue right now:', si: 'දැන් OPD පෝලිම:', ta: 'இப்போதைய OPD வரிசை:' },
} as const;

export async function startChat(opts: { patientId?: number | null; language: Language; inputMode?: InputMode }) {
  const s = await prisma.chatSession.create({
    data: { patientId: opts.patientId ?? null, language: opts.language, inputMode: opts.inputMode ?? 'TEXT', provider: getProvider().name },
  });
  return s;
}

/** Handle one patient message (or a button action) and store both sides of the conversation. */
export async function handleMessage(input: {
  chatSessionId: number;
  text?: string;
  action?: ChatAction;
  language?: Language;
  inputMode?: InputMode;
  patient: Patient | null;
}) {
  const session = await prisma.chatSession.findUniqueOrThrow({ where: { id: input.chatSessionId } });
  const settings = await getSettings();
  const text = (input.text ?? '').trim().slice(0, 2000);
  const language = text ? detectLanguage(text, input.language ?? session.language) : input.language ?? session.language;
  if (input.patient && !session.patientId) {
    await prisma.chatSession.update({ where: { id: session.id }, data: { patientId: input.patient.id } });
  }
  if (input.inputMode === 'VOICE' && session.inputMode !== 'VOICE') {
    await prisma.chatSession.update({ where: { id: session.id }, data: { inputMode: 'VOICE' } });
  }

  const ctx: ToolContext = { language, patient: input.patient, chatSessionId: session.id, cards: [] };
  let reply = '';
  let usedProvider = getProvider().name;

  if (text) {
    await prisma.chatMessage.create({ data: { chatSessionId: session.id, sender: 'PATIENT', messageText: text } });
  }

  if (input.action) {
    // buttons on cards: deterministic, no AI call needed
    try {
      if (input.action.type === 'free_days') {
        const r = (await toolByName.get('get_doctor_free_days')!.run({ doctor_id: input.action.doctorId }, ctx)) as { error?: string };
        reply = r.error ? ACTION_TEXT.error[language] : ACTION_TEXT.free_days[language];
      } else if (input.action.type === 'propose') {
        const r = (await toolByName.get('propose_booking')!.run({ session_id: input.action.sessionId, number: input.action.appointmentNo }, ctx)) as { error?: string };
        reply = r.error ? ACTION_TEXT.error[language] : ACTION_TEXT.propose[language];
      } else if (input.action.type === 'opd') {
        await toolByName.get('opd_queue_status')!.run({}, ctx);
        reply = ACTION_TEXT.opd[language];
      }
    } catch {
      reply = ACTION_TEXT.error[language];
    }
    usedProvider = 'action';
  } else if (text) {
    const emergency = settings.emergencyReply && hasDangerSigns(text);
    if (emergency) {
      ctx.cards.push({ type: 'emergency' });
      ctx.intent = 'emergency';
    }
    const history = (
      await prisma.chatMessage.findMany({ where: { chatSessionId: session.id }, orderBy: { id: 'desc' }, take: 17 })
    )
      .reverse()
      .slice(0, -1) // the message we just stored
      .map((m) => ({ role: m.sender === 'PATIENT' ? ('user' as const) : ('assistant' as const), text: m.messageText }));
    const providerInput = {
      userText: text, history, language, patient: input.patient, tools, ctx, today: todayStr(), emergency,
      voice: (input.inputMode ?? session.inputMode) === 'VOICE',
      hospital: { name: settings.hospitalName, phone: settings.hospitalPhone, address: settings.hospitalAddress },
    };
    try {
      reply = await getProvider().reply(providerInput);
    } catch (e) {
      console.error('AI provider failed, using offline assistant:', e instanceof Error ? e.message : e);
      usedProvider = 'offline-fallback';
      ctx.cards.splice(0, ctx.cards.length, ...ctx.cards.filter((c) => c.type === 'emergency'));
      reply = await getFallbackProvider().reply(providerInput);
    }
    if (emergency && !reply.includes('1990')) reply = `${EMERGENCY_TEXT[language]}\n\n${reply}`;
  }

  const order: Card['type'][] = ['emergency', 'quick_replies', 'doctors', 'booking_proposal', 'opd', 'queue_token', 'services', 'my_bookings', 'handover', 'booking_confirmed'];
  const cards = [...ctx.cards].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const msg = await prisma.chatMessage.create({
    data: {
      chatSessionId: session.id, sender: 'BOT', messageText: reply || '...', cards: cards as never,
      detectedIntent: ctx.intent ?? null, suggestedSpecialtyId: ctx.suggestedSpecialtyId ?? null,
    },
  });
  if (language !== session.language) await prisma.chatSession.update({ where: { id: session.id }, data: { language } });
  return { message: msg, language, provider: usedProvider };
}
