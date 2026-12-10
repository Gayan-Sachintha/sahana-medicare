import { Router } from 'express';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { optionalAuth, signToken } from '../middleware/auth.js';
import { body, idParam, zPhone } from '../middleware/validate.js';
import { forbidden, notFound, badRequest } from '../lib/errors.js';
import { handleMessage, startChat } from '../services/chatbot/engine.js';
import { bookChanneling, findOrCreatePatient } from '../services/booking.js';
import { verifyOtp } from './auth.js';
import { getSettings } from '../lib/settings.js';

export const chatRouter = Router();
chatRouter.use(optionalAuth);

const chatLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'You are sending messages too fast. Please wait a moment.' } });

/** A chat belongs to the signed-in patient, or to whoever holds its key (guest chats). */
async function loadOwned(req: Parameters<Parameters<typeof chatRouter.get>[1]>[0]) {
  const id = idParam(req.params.id);
  const s = await prisma.chatSession.findUnique({ where: { id } });
  if (!s) throw notFound('Chat not found');
  const key = req.header('x-chat-key');
  const state = (s.state as { key?: string } | null) ?? {};
  const isOwner = (req.auth?.kind === 'patient' && s.patientId === req.auth.patientId) || sameSecret(key, state.key);
  if (!isOwner) throw forbidden();
  return s;
}

function sameSecret(a: string | undefined, b: string | undefined) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

async function currentPatient(req: { auth?: { kind: string; patientId?: number } }) {
  if (req.auth?.kind !== 'patient' || !req.auth.patientId) return null;
  return prisma.patient.findUnique({ where: { id: req.auth.patientId } });
}

chatRouter.post('/sessions', body(z.object({ language: z.enum(['si', 'en', 'ta']).default('en'), inputMode: z.enum(['TEXT', 'VOICE']).default('TEXT') })), async (req, res) => {
  const p = await currentPatient(req);
  const s = await startChat({ patientId: p?.id, language: req.body.language, inputMode: req.body.inputMode });
  const key = crypto.randomBytes(16).toString('hex');
  await prisma.chatSession.update({ where: { id: s.id }, data: { state: { key } } });
  res.status(201).json({ id: s.id, key, language: s.language });
});

chatRouter.get('/sessions/:id', async (req, res) => {
  const s = await loadOwned(req);
  const messages = await prisma.chatMessage.findMany({ where: { chatSessionId: s.id }, orderBy: { id: 'asc' } });
  res.json({ id: s.id, language: s.language, messages });
});

chatRouter.post(
  '/sessions/:id/messages',
  chatLimiter,
  body(
    z.object({
      text: z.string().max(2000).optional(),
      language: z.enum(['si', 'en', 'ta']).optional(),
      inputMode: z.enum(['TEXT', 'VOICE']).optional(),
      action: z
        .discriminatedUnion('type', [
          z.object({ type: z.literal('free_days'), doctorId: z.number().int() }),
          z.object({ type: z.literal('propose'), sessionId: z.number().int(), appointmentNo: z.number().int().optional() }),
          z.object({ type: z.literal('opd') }),
        ])
        .optional(),
    }),
  ),
  async (req, res) => {
    const s = await loadOwned(req);
    if (!req.body.text && !req.body.action) throw badRequest('Type a message');
    const r = await handleMessage({ chatSessionId: s.id, text: req.body.text, action: req.body.action, language: req.body.language, inputMode: req.body.inputMode, patient: await currentPatient(req) });
    res.json(r);
  },
);

/**
 * The patient pressed "Confirm booking" on a booking card.
 * Signed-in patients book straight away. Guests confirm their phone with an SMS code first (and get signed in).
 */
chatRouter.post(
  '/sessions/:id/confirm',
  body(z.object({ sessionId: z.number().int(), appointmentNo: z.number().int().min(1).optional(), fullName: z.string().min(2).max(100).optional(), phone: zPhone.optional(), code: z.string().optional() })),
  async (req, res) => {
    const s = await loadOwned(req);
    const settings = await getSettings();
    if (!settings.chatbotCanBook) throw forbidden('Booking in chat is turned off');
    let p = await currentPatient(req);
    let token: string | undefined;
    if (!p) {
      if (!req.body.phone || !req.body.code) throw badRequest('Enter your phone number and the SMS code');
      const phone = await verifyOtp(req.body.phone, req.body.code);
      const existing = await prisma.patient.findUnique({ where: { phone } });
      if (!existing && !req.body.fullName) throw badRequest('Please enter your name', { needName: true });
      p = existing ?? (await findOrCreatePatient({ fullName: req.body.fullName!, phone, preferredLanguage: s.language }));
      token = signToken({ kind: 'patient', patientId: p.id, name: p.fullName }, '30d');
      await prisma.chatSession.update({ where: { id: s.id }, data: { patientId: p.id } });
    }
    const appt = await bookChanneling({ patientId: p.id, sessionId: req.body.sessionId, appointmentNo: req.body.appointmentNo, channel: s.inputMode === 'VOICE' ? 'VOICE' : 'CHATBOT', chatSessionId: s.id });
    const text = {
      en: `Booked! You are No. ${appt.appointmentNo} on ${appt.date} at about ${appt.time}. Ref ${appt.referenceNo}. I sent the details by SMS. Please pay at the hospital counter.`,
      si: `වෙන්කළා! ඔබ ${appt.date} දින අංක ${appt.appointmentNo}, වේලාව ${appt.time} පමණ. යොමු අංකය ${appt.referenceNo}. විස්තර SMS මගින් යැව්වා. ගෙවීම රෝහල් කවුන්ටරයේදී.`,
      ta: `பதிவு செய்யப்பட்டது! நீங்கள் ${appt.date} அன்று எண் ${appt.appointmentNo}, சுமார் ${appt.time}. குறிப்பு ${appt.referenceNo}. விவரங்கள் SMS மூலம் அனுப்பப்பட்டன. கட்டணம் கவுண்டரில்.`,
    }[s.language];
    const message = await prisma.chatMessage.create({
      data: { chatSessionId: s.id, sender: 'BOT', messageText: text, detectedIntent: 'booked', cards: [{ type: 'booking_confirmed', appointment: appt }] as never },
    });
    res.json({ appointment: appt, message, token, patient: token ? p : undefined });
  },
);
