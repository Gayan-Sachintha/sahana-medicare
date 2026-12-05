import type { Language, Patient } from '@prisma/client';
import { prisma } from '../../db.js';
import { addDays, todayStr } from '../../lib/dates.js';
import { doctorAvailability, type SessionAvailability } from '../sessions.js';
import { searchKnowledge } from './rag.js';
import { findToken, liveSession, queueState } from '../queue.js';
import { getClosure } from '../closures.js';
import { appointmentInclude, shapeAppointment } from '../booking.js';
import { getSettings } from '../../lib/settings.js';

export type Card =
  | { type: 'quick_replies'; groups: { label?: string; options: string[]; multi?: boolean }[] }
  | { type: 'doctors'; doctors: DoctorCard[]; focusDate?: string }
  | { type: 'booking_proposal'; sessionId: number; appointmentNo: number; time: string; doctor: DoctorCard; session: SessionAvailability; price: number; needsDetails: boolean; patient?: { fullName: string; phone: string } }
  | { type: 'booking_confirmed'; appointment: unknown }
  | { type: 'opd'; waitMins: number; nowServing: string[]; waitingCount: number }
  | { type: 'queue_token'; result: unknown }
  | { type: 'services'; services: { id: number; name: string; price: number; category: string; needsDoctor: boolean }[] }
  | { type: 'my_bookings'; bookings: unknown[] }
  | { type: 'emergency' }
  | { type: 'handover' };

export type DoctorCard = {
  id: number;
  name: string;
  specialty: { id: number; nameEn: string; nameSi: string; nameTa: string };
  qualifications: string;
  photoUrl: string | null;
  languages: string[];
  roomNo: string | null;
  price: number;
  sessions: SessionAvailability[];
};

export type ToolContext = {
  language: Language;
  patient: Patient | null;
  chatSessionId: number;
  cards: Card[];
  suggestedSpecialtyId?: number;
  intent?: string;
};

type JsonSchema = { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };

export type Tool = {
  name: string;
  description: string;
  input_schema: JsonSchema;
  run: (input: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;
};

function pushCard(ctx: ToolContext, card: Card) {
  // keep only the newest card of each type (except quick replies)
  const i = ctx.cards.findIndex((c) => c.type === card.type);
  if (i >= 0) ctx.cards.splice(i, 1);
  ctx.cards.push(card);
}

export async function doctorCard(doctorId: number, from = todayStr(), days = 7): Promise<DoctorCard | null> {
  const d = await prisma.doctor.findUnique({ where: { id: doctorId }, include: { specialty: true } });
  if (!d || !d.isActive || !d.isVisibleToPatients) return null;
  const sessions = (await doctorAvailability(d.id, from, days)).filter((s) => s.label !== 'past');
  return {
    id: d.id, name: `${d.title} ${d.fullName}`,
    specialty: { id: d.specialty.id, nameEn: d.specialty.nameEn, nameSi: d.specialty.nameSi, nameTa: d.specialty.nameTa },
    qualifications: d.qualifications, photoUrl: d.photoUrl, languages: d.languagesSpoken.split(',').map((s) => s.trim()),
    roomNo: sessions[0]?.roomNo ?? null, price: Number(d.channelingPrice), sessions,
  };
}

/** Short text form of a doctor for the language model. */
function doctorForModel(c: DoctorCard) {
  return {
    doctor_id: c.id, name: c.name, specialty: c.specialty.nameEn, qualifications: c.qualifications, languages: c.languages,
    fee_lkr_pay_at_counter: c.price,
    sessions: c.sessions.slice(0, 8).map((s) => ({
      session_id: s.sessionId, date: s.date, starts: s.startTime, room: s.roomNo, free_count: s.freeSlots,
      free_numbers_with_times: s.freeNumbers.slice(0, 6).map((f) => `No.${f.no} ~${f.time}`), status: s.label,
    })),
  };
}

export async function findSpecialty(q: string) {
  const all = await prisma.specialty.findMany();
  const s = q.toLowerCase().trim();
  return (
    all.find((x) => [x.nameEn, x.nameSi, x.nameTa].some((n) => n.toLowerCase() === s)) ??
    all.find((x) => [x.nameEn, x.nameSi, x.nameTa].some((n) => n.toLowerCase().includes(s) || s.includes(n.toLowerCase()))) ??
    null
  );
}

export const tools: Tool[] = [
  {
    name: 'list_specialties',
    description: 'List the medical specialties available at Sahana Hospital, with their names in English, Sinhala and Tamil.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      const sp = await prisma.specialty.findMany({ include: { _count: { select: { doctors: { where: { isActive: true, isVisibleToPatients: true } } } } } });
      return sp.filter((s) => s._count.doctors > 0).map((s) => ({ id: s.id, en: s.nameEn, si: s.nameSi, ta: s.nameTa, description: s.description }));
    },
  },
  {
    name: 'find_doctors',
    description:
      'Find doctors by specialty (English specialty name such as "Neurology" or "Cardiology") or by doctor name, with their upcoming channeling sessions and free numbers. ' +
      'Shows doctor cards with bookable times to the patient. Use this after you know which specialty fits the symptoms.',
    input_schema: {
      type: 'object',
      properties: {
        specialty: { type: 'string', description: 'Specialty name in English, e.g. "Neurology"' },
        doctor_name: { type: 'string', description: 'Part of the doctor name' },
        from_date: { type: 'string', description: 'YYYY-MM-DD, default today' },
      },
      additionalProperties: false,
    },
    async run(input, ctx) {
      const from = (input.from_date as string) || todayStr();
      let specialtyId: number | undefined;
      if (input.specialty) {
        const sp = await findSpecialty(String(input.specialty));
        if (!sp) return { error: `No specialty called ${input.specialty}. Call list_specialties to see the options.` };
        specialtyId = sp.id;
        ctx.suggestedSpecialtyId = sp.id;
      }
      const name = input.doctor_name ? String(input.doctor_name).replace(/^dr\.?\s*/i, '') : undefined;
      const docs = await prisma.doctor.findMany({
        where: {
          isActive: true, isVisibleToPatients: true,
          ...(specialtyId ? { specialtyId } : {}),
          ...(name ? { fullName: { contains: name, mode: 'insensitive' } } : {}),
        },
        take: 4,
      });
      const cards = (await Promise.all(docs.map((d) => doctorCard(d.id, from)))).filter(Boolean) as DoctorCard[];
      // doctors with a free session soonest come first
      cards.sort((a, b) => {
        const fa = a.sessions.find((s) => s.freeSlots > 0)?.date ?? '9999';
        const fb = b.sessions.find((s) => s.freeSlots > 0)?.date ?? '9999';
        return fa.localeCompare(fb);
      });
      if (cards.length) pushCard(ctx, { type: 'doctors', doctors: cards.slice(0, 3), focusDate: from });
      ctx.intent = ctx.intent ?? 'find_doctor';
      const closure = await getClosure(from);
      return { doctors: cards.map(doctorForModel), closure_on_from_date: closure ? closure.reason : null };
    },
  },
  {
    name: 'get_doctor_free_days',
    description: "Get one doctor's sessions for the next 14 days with free numbers (use when today does not suit the patient). Shows a day picker to the patient.",
    input_schema: {
      type: 'object',
      properties: { doctor_id: { type: 'integer' }, from_date: { type: 'string', description: 'YYYY-MM-DD, default today' } },
      required: ['doctor_id'],
      additionalProperties: false,
    },
    async run(input, ctx) {
      const card = await doctorCard(Number(input.doctor_id), (input.from_date as string) || todayStr(), 14);
      if (!card) return { error: 'Doctor not found' };
      pushCard(ctx, { type: 'doctors', doctors: [card], focusDate: addDays(todayStr(), 1) });
      return doctorForModel(card);
    },
  },
  {
    name: 'propose_booking',
    description:
      'Show the patient a booking confirmation card for one channeling session. The patient must press "Confirm booking" on the card; ' +
      'you cannot book without that. Use when the patient picked a doctor and a session.',
    input_schema: {
      type: 'object',
      properties: { session_id: { type: 'integer' }, number: { type: 'integer', description: 'A specific free number (time) the patient chose. Leave out for the first free number.' } },
      required: ['session_id'],
      additionalProperties: false,
    },
    async run(input, ctx) {
      const s = await getSettings();
      if (!s.chatbotCanBook) return { error: 'Booking in chat is turned off. Ask the patient to use the Find a Doctor page or call the hospital.' };
      const session = await prisma.channelSession.findUnique({ where: { id: Number(input.session_id) } });
      if (!session) return { error: 'Session not found' };
      const card = await doctorCard(session.doctorId, todayStr(), 30);
      const avail = card?.sessions.find((x) => x.sessionId === session.id);
      if (!card || !avail) return { error: 'This session is not available' };
      if (avail.freeSlots <= 0 || avail.label === 'cancelled') return { error: 'This session is full or cancelled. Offer another day.' };
      const chosen = input.number ? avail.freeNumbers.find((f) => f.no === Number(input.number)) : avail.freeNumbers[0];
      if (!chosen) return { error: `Number ${input.number} is not free. Free numbers: ${avail.freeNumbers.slice(0, 8).map((f) => f.no).join(', ')}` };
      pushCard(ctx, {
        type: 'booking_proposal', sessionId: session.id, appointmentNo: chosen.no, time: chosen.time, doctor: { ...card, sessions: [] }, session: avail, price: card.price,
        needsDetails: !ctx.patient, patient: ctx.patient ? { fullName: ctx.patient.fullName, phone: ctx.patient.phone } : undefined,
      });
      ctx.intent = 'booking';
      return { shown: true, number: chosen.no, estimated_time: chosen.time, note: 'Ask the patient to check the details and press Confirm booking.' };
    },
  },
  {
    name: 'search_hospital_info',
    description:
      'Search the hospital knowledge base (opening hours, OPD rules, services, prices, preparation for tests, policies, FAQs). ' +
      'Always use this before answering a question about the hospital. Answer only from what it returns.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
    async run(input, ctx) {
      ctx.intent = ctx.intent ?? 'hospital_info';
      const hits = await searchKnowledge(String(input.query), 3);
      return hits.length ? hits : { result: 'Nothing found in the knowledge base.' };
    },
  },
  {
    name: 'opd_queue_status',
    description: 'Live OPD (walk-in clinic) queue: token now being served, people waiting and the ML-predicted wait time. Give a token like "A-042" to find its position.',
    input_schema: { type: 'object', properties: { token: { type: 'string' } }, additionalProperties: false },
    async run(input, ctx) {
      ctx.intent = 'queue_status';
      if (input.token) {
        const r = await findToken(String(input.token));
        pushCard(ctx, { type: 'queue_token', result: r });
        return r ?? { status: 'OPD is not running now' };
      }
      const session = await liveSession();
      if (!session) return { status: 'OPD is not running right now' };
      const st = await queueState(session.id);
      pushCard(ctx, { type: 'opd', waitMins: st.stats.newArrivalWaitMins, nowServing: st.nowServing.map((n) => n.token), waitingCount: st.stats.waitingCount });
      return { now_serving: st.nowServing.map((n) => n.token), waiting: st.stats.waitingCount, predicted_wait_minutes_for_new_patient: st.stats.newArrivalWaitMins, room: st.session.roomNo };
    },
  },
  {
    name: 'list_services',
    description: 'List bookable hospital services such as lab tests, scans and procedures with prices (paid at the counter).',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, additionalProperties: false },
    async run(input, ctx) {
      const q = input.query ? String(input.query) : '';
      const svcs = await prisma.service.findMany({
        where: {
          isActive: true,
          ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { nameSi: { contains: q } }, { nameTa: { contains: q } }] } : {}),
        },
        take: 8,
      });
      const list = svcs.map((s) => ({ id: s.id, name: ctx.language === 'si' ? s.nameSi : ctx.language === 'ta' ? s.nameTa : s.name, price: Number(s.price), category: s.category, needsDoctor: s.needsDoctor }));
      if (list.length) pushCard(ctx, { type: 'services', services: list });
      ctx.intent = ctx.intent ?? 'services';
      return list.map((s) => ({ ...s, preparation: svcs.find((x) => x.id === s.id)?.preparation }));
    },
  },
  {
    name: 'my_bookings',
    description: "The signed-in patient's upcoming bookings. Only works when the patient is signed in.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_input, ctx) {
      if (!ctx.patient) return { error: 'The patient is not signed in. Ask them to sign in with their phone number to see bookings.' };
      const list = await prisma.appointment.findMany({
        where: { patientId: ctx.patient.id, status: { in: ['BOOKED', 'CHECKED_IN'] }, bookingDate: { gte: new Date(`${todayStr()}T00:00:00Z`) } },
        include: appointmentInclude,
        orderBy: { bookingDate: 'asc' },
        take: 5,
      });
      const shaped = list.map(shapeAppointment);
      pushCard(ctx, { type: 'my_bookings', bookings: shaped });
      ctx.intent = 'my_bookings';
      return shaped.map((a) => ({ ref: a.referenceNo, date: a.date, time: a.time, number: a.appointmentNo, doctor: a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : null, service: a.service?.name ?? null, status: a.status }));
    },
  },
  {
    name: 'hand_over_to_staff',
    description: 'Hand the conversation to hospital staff for a call-back, when you cannot help or the patient asks for a person.',
    input_schema: { type: 'object', properties: { reason: { type: 'string' } }, required: ['reason'], additionalProperties: false },
    async run(input, ctx) {
      const s = await getSettings();
      if (!s.chatHandover) return { error: 'Hand over is turned off. Give the hospital phone number instead: ' + s.hospitalPhone };
      const cs = await prisma.chatSession.findUnique({ where: { id: ctx.chatSessionId } });
      const state = (cs?.state as Record<string, unknown>) ?? {};
      await prisma.chatSession.update({ where: { id: ctx.chatSessionId }, data: { state: { ...state, handedOver: true, handoverReason: String(input.reason) } } });
      pushCard(ctx, { type: 'handover' });
      ctx.intent = 'handover';
      return { done: true, hospital_phone: s.hospitalPhone };
    },
  },
];

export const toolByName = new Map(tools.map((t) => [t.name, t]));
