import type { Language, Specialty } from '@prisma/client';
import { prisma } from '../../db.js';
import type { ChatProvider, ProviderInput } from './types.js';
import { toolByName, type DoctorCard } from '../chatbot/tools.js';
import { searchKnowledge, tokenize } from '../chatbot/rag.js';

/**
 * Offline assistant: works with no AI API key (rule based).
 * Uses the same tools as the Claude provider, so cards and bookings work the same way.
 */

const P = {
  greet: {
    en: "Hello! I'm Sahana, the hospital assistant. Tell me how you feel and I'll find the right doctor. I can also show the OPD queue or your bookings.",
    si: 'ආයුබෝවන්! මම සහන, රෝහල් සහායිකාව. ඔබට දැනෙන දේ කියන්න, මම සුදුසු වෛද්‍යවරයා සොයා දෙන්නම්. OPD පෝලිම හෝ ඔබගේ වෙන්කිරීම් ද පෙන්විය හැක.',
    ta: 'வணக்கம்! நான் சஹன, மருத்துவமனை உதவியாளர். உங்களுக்கு என்ன உணர்கிறீர்கள் என்று சொல்லுங்கள், சரியான மருத்துவரைக் கண்டுபிடிக்கிறேன்.',
  },
  suggest: {
    en: 'This is best checked by a {spec} specialist. Here is who is free:',
    si: 'මෙය {spec} වෛද්‍යවරයෙකු හමුවීම සුදුසුයි. ලබා ගත හැකි වෛද්‍යවරුන්:',
    ta: 'இதை {spec} மருத்துவர் பார்ப்பது சிறந்தது. கிடைக்கும் மருத்துவர்கள்:',
  },
  noDoctor: {
    en: 'This is best checked by a {spec} specialist, but no doctor of that specialty is free in the next days. You can visit the OPD or call {phone}.',
    si: 'මෙය {spec} වෛද්‍යවරයෙකු හමුවීම සුදුසුයි, නමුත් ළඟ දිනවල නිදහස් වෛද්‍යවරයෙක් නැත. OPD වෙත පැමිණෙන්න හෝ {phone} අමතන්න.',
    ta: 'இதை {spec} மருத்துவர் பார்ப்பது சிறந்தது, ஆனால் அடுத்த நாட்களில் மருத்துவர் இல்லை. OPD க்கு வாருங்கள் அல்லது {phone} அழைக்கவும்.',
  },
  doctorFound: { en: 'Here are the free times for {name}:', si: '{name} වෛද්‍යවරයාගේ නිදහස් වේලාවන්:', ta: '{name} அவர்களின் கிடைக்கும் நேரங்கள்:' },
  freeDays: { en: "Here are {name}'s next free days. Pick a day and a time:", si: '{name} වෛද්‍යවරයාගේ ඊළඟ නිදහස් දින මෙන්න. දිනයක් සහ වේලාවක් තෝරන්න:', ta: '{name} அவர்களின் அடுத்த கிடைக்கும் நாட்கள். ஒரு நாள் மற்றும் நேரத்தைத் தேர்ந்தெடுக்கவும்:' },
  followUp: {
    en: 'I want to find the right doctor for you. A few quick questions: do you also have any of these?',
    si: 'ඔබට සුදුසුම වෛද්‍යවරයා සොයන්න කැමතියි. ඔබට මේවායින් කිසිවක් තිබේද?',
    ta: 'உங்களுக்கு சரியான மருத்துவரைக் கண்டுபிடிக்க விரும்புகிறேன். இவற்றில் ஏதாவது உள்ளதா?',
  },
  who: { en: 'Who is the patient?', si: 'රෝගියා කවුද?', ta: 'நோயாளி யார்?' },
  general: {
    en: 'I could not match that to one specialty, so a General Physician is a good first step. Here is who is free:',
    si: 'මෙය එක් විශේෂඥතාවයකට ගැලපීමට නොහැකි විය, එබැවින් සාමාන්‍ය වෛද්‍යවරයෙකු හමුවීම හොඳ පළමු පියවරයි:',
    ta: 'இதை ஒரு சிறப்புத் துறையுடன் பொருத்த முடியவில்லை, எனவே பொது மருத்துவர் நல்ல முதல் படி:',
  },
  info: { en: 'From the hospital information:', si: 'රෝහල් තොරතුරු අනුව:', ta: 'மருத்துவமனை தகவலின்படி:' },
  unknown: {
    en: "Sorry, I'm not sure about that. You can call {phone}, or I can ask our staff to call you back.",
    si: 'සමාවන්න, ඒ ගැන මට විශ්වාස නැත. {phone} අමතන්න, නැතහොත් අපගේ කාර්ය මණ්ඩලයට ඔබව ඇමතීමට කියන්නම්.',
    ta: 'மன்னிக்கவும், அதைப் பற்றி உறுதியாக தெரியவில்லை. {phone} அழைக்கவும், அல்லது எங்கள் ஊழியர்கள் உங்களை அழைக்கச் சொல்கிறேன்.',
  },
  queue: {
    en: 'OPD now: serving {serving}. {waiting} patients waiting. A new patient would wait about {wait} minutes.',
    si: 'OPD දැන්: {serving} අංකය සේවය ලබයි. රෝගීන් {waiting} දෙනෙක් රැඳී සිටී. අලුත් රෝගියෙකුට මිනිත්තු {wait}ක් පමණ රැඳී සිටීමට සිදුවේ.',
    ta: 'OPD இப்போது: {serving} சேவை பெறுகிறது. {waiting} நோயாளிகள் காத்திருக்கின்றனர். புதிய நோயாளி சுமார் {wait} நிமிடம் காத்திருக்க வேண்டும்.',
  },
  queueClosed: { en: 'The OPD is not running right now.', si: 'OPD දැනට ක්‍රියාත්මක නොවේ.', ta: 'OPD இப்போது இயங்கவில்லை.' },
  token: {
    en: 'Token {token}: {pos} patients ahead of you, about {wait} minutes.',
    si: 'ටෝකන් {token}: ඔබට පෙර රෝගීන් {pos}යි, මිනිත්තු {wait}ක් පමණ.',
    ta: 'டோக்கன் {token}: உங்களுக்கு முன் {pos} நோயாளிகள், சுமார் {wait} நிமிடம்.',
  },
  tokenNow: { en: 'Token {token} is being seen now. Please go in.', si: 'ටෝකන් {token} දැන් සේවය ලබයි. කරුණාකර ඇතුළට යන්න.', ta: 'டோக்கன் {token} இப்போது பார்க்கப்படுகிறது. உள்ளே செல்லவும்.' },
  tokenMissing: { en: 'I could not find token {token} in the queue today.', si: 'අද පෝලිමේ {token} ටෝකනය හමු නොවීය.', ta: 'இன்று வரிசையில் {token} டோக்கன் இல்லை.' },
  services: { en: 'These are the services you can book. Payment is at the counter.', si: 'ඔබට වෙන්කළ හැකි සේවාවන් මෙන්න. ගෙවීම කවුන්ටරයේදී.', ta: 'நீங்கள் பதிவு செய்யக்கூடிய சேவைகள். கட்டணம் கவுண்டரில்.' },
  bookings: { en: 'Here are your upcoming bookings:', si: 'ඔබගේ ඉදිරි වෙන්කිරීම්:', ta: 'உங்கள் வரவிருக்கும் முன்பதிவுகள்:' },
  noBookings: { en: 'You have no upcoming bookings.', si: 'ඔබට ඉදිරි වෙන්කිරීම් නැත.', ta: 'உங்களுக்கு வரவிருக்கும் முன்பதிவுகள் இல்லை.' },
  signIn: { en: 'Please sign in with your phone number to see your bookings.', si: 'ඔබගේ වෙන්කිරීම් බැලීමට දුරකථන අංකයෙන් ඇතුළු වන්න.', ta: 'உங்கள் முன்பதிவுகளைப் பார்க்க தொலைபேசி எண்ணுடன் உள்நுழையவும்.' },
  handover: { en: 'I have asked our staff to call you back soon. You can also call {phone}.', si: 'ඔබව ඉක්මනින් ඇමතීමට අපගේ කාර්ය මණ්ඩලයට දැනුම් දුන්නා. {phone} ද අමතන්න පුළුවන්.', ta: 'எங்கள் ஊழியர்கள் விரைவில் உங்களை அழைப்பார்கள். {phone} அழைக்கவும் முடியும்.' },
};

const FOLLOW_UPS: Record<Language, string[]> = {
  en: ['Fever', 'Headache', 'Chest discomfort', 'Stomach pain', 'Skin rash', 'Joint pain', 'Cough', 'None of these'],
  si: ['උණ', 'හිසරදය', 'පපුවේ අපහසුව', 'බඩේ කැක්කුම', 'සමේ කැසීම', 'සන්ධි වේදනාව', 'කැස්ස', 'මේ කිසිවක් නැත'],
  ta: ['காய்ச்சல்', 'தலைவலி', 'நெஞ்சு அசௌகரியம்', 'வயிற்று வலி', 'தோல் அரிப்பு', 'மூட்டு வலி', 'இருமல்', 'இவை எதுவுமில்லை'],
};
const WHO: Record<Language, string[]> = {
  en: ['Myself (adult)', 'Child under 12', 'Older than 65'],
  si: ['මම (වැඩිහිටි)', 'අවු. 12ට අඩු දරුවෙක්', 'අවු. 65ට වැඩි'],
  ta: ['நான் (பெரியவர்)', '12 வயதுக்குட்பட்ட குழந்தை', '65 வயதுக்கு மேல்'],
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const specName = (s: Pick<Specialty, 'nameEn' | 'nameSi' | 'nameTa'>, l: Language) => (l === 'si' ? s.nameSi : l === 'ta' ? s.nameTa : s.nameEn);

const RE = {
  greet: /^(hi|hello|hey|good (morning|afternoon|evening)|ayubowan|ආයුබෝවන්|හලෝ|வணக்கம்|ஹலோ)\b/i,
  token: /\b([A-C])\s*-?\s*(\d{1,3})\b/i,
  queue: /(queue|opd|wait(ing)? time|token|පෝලිම|ටෝකන්|පොරොත්තු|වරිසை|வரிசை|டோக்கன்|காத்திரு)/i,
  myBookings: /(my booking|my appointment|bookings|මගේ වෙන්කිරීම|என் முன்பதிவு|முன்பதிவுகள்)/i,
  services: /(service|lab|test|scan|x-?ray|ecg|blood test|සේවා|පරීක්ෂණ|ස්කෑන්|සේවාව|சேவை|பரிசோதனை|ஸ்கேன்)/i,
  child: /(child|kid|baby|son|daughter|under 12|දරුව|බබා|ළමයා|12ට අඩු|குழந்தை|மகன்|மகள்|12 வயதுக்குட்பட்ட)/i,
  handover: /(talk to (a )?(person|human|staff)|call me|call back|කෙනෙක් එක්ක කතා|ඇමතුමක්|மனிதருடன்|அழைக்கவும்)/i,
  info: /(open|time|hour|price|fee|cost|charge|how much|parking|visit|policy|cancel|refund|where|address|ගාස්තු|මිල|වෙලාව|කීයද|විවෘත|කොහෙද|கட்டணம்|நேரம்|எவ்வளவு|எங்கே)/i,
};

async function scoreSpecialties(text: string) {
  const sps = await prisma.specialty.findMany({ include: { _count: { select: { doctors: { where: { isActive: true, isVisibleToPatients: true } } } } } });
  const lower = text.toLowerCase();
  const words = new Set(tokenize(text));
  const scored = sps
    .filter((s) => s._count.doctors > 0)
    .map((s) => {
      const kws = [s.nameEn, s.nameSi, s.nameTa, ...s.keywords.split(',')].map((k) => k.trim().toLowerCase()).filter(Boolean);
      let score = 0;
      for (const k of kws) {
        if (k.includes(' ') || /[^\x00-\x7F]/.test(k)) {
          if (lower.includes(k)) score += k.length > 6 ? 2 : 1.5;
        } else if (words.has(k) || (k.length > 4 && [...words].some((w) => w.startsWith(k.slice(0, -1))))) score += 1;
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored;
}

export class OfflineProvider implements ChatProvider {
  name = 'offline';

  async reply(p: ProviderInput): Promise<string> {
    const L = p.language;
    const t = p.userText.trim();
    const ctx = p.ctx;
    const run = (name: string, input: Record<string, unknown> = {}) => toolByName.get(name)!.run(input, ctx);
    const phone = p.hospital.phone;

    if (RE.handover.test(t)) {
      await run('hand_over_to_staff', { reason: t });
      return fill(P.handover[L], { phone });
    }

    const tokenMatch = t.match(RE.token);
    if (tokenMatch && RE.queue.test(t + ' token')) {
      const token = `${tokenMatch[1].toUpperCase()}-${tokenMatch[2].padStart(3, '0')}`;
      const r = (await run('opd_queue_status', { token })) as { status?: string; position?: number; predictedWaitMins?: number };
      if (r.status === 'WAITING') return fill(P.token[L], { token, pos: (r.position ?? 1) - 1, wait: r.predictedWaitMins ?? 0 });
      if (r.status === 'IN_CONSULTATION') return fill(P.tokenNow[L], { token });
      return fill(P.tokenMissing[L], { token });
    }
    if (RE.queue.test(t)) {
      const r = (await run('opd_queue_status')) as { now_serving?: string[]; waiting?: number; predicted_wait_minutes_for_new_patient?: number; status?: string };
      if (r.status) return P.queueClosed[L];
      return fill(P.queue[L], { serving: r.now_serving?.join(', ') || '-', waiting: r.waiting ?? 0, wait: r.predicted_wait_minutes_for_new_patient ?? 0 });
    }
    if (RE.myBookings.test(t)) {
      const r = await run('my_bookings');
      if (!Array.isArray(r)) return P.signIn[L];
      return r.length ? P.bookings[L] : P.noBookings[L];
    }

    // a doctor's name?
    const docs = await prisma.doctor.findMany({ where: { isActive: true, isVisibleToPatients: true }, select: { id: true, fullName: true } });
    const lower = t.toLowerCase();
    const byName = docs.find((d) => d.fullName.toLowerCase().split(' ').some((part) => part.length > 3 && lower.includes(part)));
    if (byName) {
      await run('find_doctors', { doctor_name: byName.fullName });
      const card = ctx.cards.find((c) => c.type === 'doctors');
      const name = card && card.type === 'doctors' ? card.doctors[0]?.name : byName.fullName;
      return fill(P.doctorFound[L], { name: name ?? byName.fullName });
    }

    if (RE.greet.test(t) && t.split(/\s+/).length <= 3) return P.greet[L];

    // symptoms -> specialty
    const childCase = RE.child.test(t);
    const fullText = [...p.history.filter((h) => h.role === 'user').slice(-2).map((h) => h.text), t].join(' ');
    let scored = await scoreSpecialties(t);
    if (!scored.length) scored = await scoreSpecialties(fullText);
    let pick: Specialty | null = scored[0]?.s ?? null;
    if (childCase) {
      const paed = await prisma.specialty.findFirst({ where: { nameEn: { contains: 'Paediatric', mode: 'insensitive' } } });
      if (paed) pick = paed;
    }
    if (pick && !RE.info.test(t)) {
      await run('find_doctors', { specialty: pick.nameEn });
      const card = ctx.cards.find((c) => c.type === 'doctors') as { doctors: DoctorCard[] } | undefined;
      ctx.intent = 'symptom_check';
      if (!card?.doctors.length) return fill(P.noDoctor[L], { spec: specName(pick, L), phone });
      return fill(P.suggest[L], { spec: specName(pick, L) });
    }

    // hospital questions -> knowledge base
    if (RE.services.test(t) && !RE.info.test(t)) {
      await run('list_services', {});
      return P.services[L];
    }
    const hits = await searchKnowledge(t, 2);
    if (hits.length) {
      ctx.intent = 'hospital_info';
      const best = hits[0].text.length > 450 ? hits[0].text.slice(0, 450).replace(/\s\S*$/, '') + '...' : hits[0].text;
      return `${P.info[L]}\n${best}`;
    }

    // not clear: ask follow-up questions once, then fall back to a general physician
    const askedBefore = p.history.some((h) => h.role === 'assistant' && h.text === P.followUp[L]);
    if (!askedBefore) {
      ctx.cards.push({ type: 'quick_replies', groups: [{ options: FOLLOW_UPS[L], multi: true }, { label: P.who[L], options: WHO[L] }] });
      ctx.intent = 'follow_up';
      return P.followUp[L];
    }
    const gp = await prisma.specialty.findFirst({ where: { nameEn: { contains: 'General', mode: 'insensitive' } } });
    if (gp) {
      await run('find_doctors', { specialty: gp.nameEn });
      ctx.intent = 'symptom_check';
      return P.general[L];
    }
    return fill(P.unknown[L], { phone });
  }
}
