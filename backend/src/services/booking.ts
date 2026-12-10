import { clearCache } from '../lib/cache.js';
import type { BookingChannel, Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { badRequest, conflict, HttpError, notFound } from '../lib/errors.js';
import { config } from '../config.js';
import { dateOnly, dateStr, fromMinutes, hm, todayStr, toMinutes } from '../lib/dates.js';
import { getClosure, closureBlocks } from './closures.js';
import { notifyAppointment } from './notify/index.js';
import { audit } from '../lib/audit.js';
import { getSettings } from '../lib/settings.js';
import { estimatedTime, freeNumbersFor } from './sessions.js';
import { normalizePhone } from '../lib/phone.js';

const ONLINE: BookingChannel[] = ['WEB', 'CHATBOT', 'VOICE'];

type BookBase = {
  patientId: number;
  channel: BookingChannel;
  bookedByUserId?: number | null;
  chatSessionId?: number | null;
  notes?: string;
};

export const refFor = (id: number) => `SM${String(id).padStart(6, '0')}`;

/** Find a patient by phone or create one (used by phone, walk-in and chatbot bookings). */
export async function findOrCreatePatient(input: { fullName: string; phone: string; email?: string | null; nic?: string | null; preferredLanguage?: 'si' | 'en' | 'ta' }) {
  const phone = normalizePhone(input.phone);
  const existing = await prisma.patient.findUnique({ where: { phone } });
  if (existing) return existing;
  return prisma.patient.create({
    data: {
      fullName: input.fullName.trim(), phone, email: input.email || null, nic: input.nic || null,
      preferredLanguage: input.preferredLanguage ?? 'en',
    },
  });
}

/** Book a channeling appointment. Uses a row lock so two people cannot take the same number. */
/**
 * One patient cannot hold more than MAX_ACTIVE_ONLINE_BOOKINGS upcoming online bookings, so nobody can
 * take all the numbers of a doctor from the website or the chatbot. Staff bookings (phone, walk-in) are not limited.
 */
async function checkOnlineBookingLimit(input: BookBase) {
  if (!ONLINE.includes(input.channel)) return;
  const active = await prisma.appointment.count({
    where: { patientId: input.patientId, status: { in: ['BOOKED', 'CHECKED_IN'] }, bookingChannel: { in: ONLINE }, bookingDate: { gte: dateOnly(todayStr()) } },
  });
  if (active >= config.maxActiveOnlineBookings) {
    throw new HttpError(429, `You already have ${active} upcoming bookings. Please attend or cancel one first, or call the hospital.`);
  }
}

export async function bookChanneling(input: BookBase & { sessionId: number; serviceId?: number | null; appointmentNo?: number }) {
  await checkOnlineBookingLimit(input);
  const appt = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ChannelSession" WHERE id = ${input.sessionId} FOR UPDATE`;
    const session = await tx.channelSession.findUnique({ where: { id: input.sessionId }, include: { doctor: true } });
    if (!session) throw notFound('Session not found');
    if (session.status === 'CANCELLED') throw conflict('This session was cancelled');
    if (session.status === 'COMPLETED') throw conflict('This session is over');
    if (!session.doctor.isActive) throw conflict('This doctor is not taking bookings');
    const date = dateStr(session.sessionDate);
    const today = todayStr();
    if (date < today || (date === today && session.endTime <= hm())) throw conflict('This session has already ended');
    // the patient may pick a number (time); otherwise they get the first free one
    const takenRows = await tx.appointment.findMany({ where: { sessionId: session.id, status: { not: 'CANCELLED' } }, select: { appointmentNo: true } });
    const free = freeNumbersFor(session, new Set(takenRows.map((r) => r.appointmentNo)), session.doctor.avgConsultMins);
    if (!free.length) throw conflict('Sorry, this session is full');
    let number = free[0].no;
    if (input.appointmentNo) {
      if (!free.some((f) => f.no === input.appointmentNo)) throw conflict(`Number ${input.appointmentNo} was just taken. Please pick another time.`);
      number = input.appointmentNo;
    }
    const closure = await getClosure(date);
    if (closureBlocks(closure, 'channeling', session.startTime, session.endTime)) throw conflict('The hospital is closed on this date');
    if (ONLINE.includes(input.channel) && closureBlocks(closure, 'online')) throw conflict('Online booking is closed for this date. Please call the hospital.');
    const dup = await tx.appointment.findFirst({
      where: { patientId: input.patientId, sessionId: session.id, status: { notIn: ['CANCELLED'] } },
    });
    if (dup) throw conflict(`You already have number ${dup.appointmentNo} in this session (Ref ${dup.referenceNo})`);

    let price = session.doctor.channelingPrice;
    let share = session.doctor.doctorSharePercent;
    if (input.serviceId) {
      const svc = await tx.service.findUnique({ where: { id: input.serviceId } });
      if (!svc || !svc.isActive) throw notFound('Service not found');
      price = svc.price;
      share = svc.doctorSharePercent;
    }

    await tx.channelSession.update({ where: { id: session.id }, data: { bookedCount: Math.max(session.bookedCount, number) } });
    const created = await tx.appointment.create({
      data: {
        referenceNo: `TMP-${Date.now()}-${Math.random()}`,
        patientId: input.patientId, sessionId: session.id, serviceId: input.serviceId ?? null,
        bookedByUserId: input.bookedByUserId ?? null, chatSessionId: input.chatSessionId ?? null,
        appointmentNo: number, bookingDate: session.sessionDate, bookingChannel: input.channel,
        price, doctorSharePercent: share, notes: input.notes,
      },
    });
    const a = await tx.appointment.update({ where: { id: created.id }, data: { referenceNo: refFor(created.id) } });
    if (input.bookedByUserId) await audit(input.bookedByUserId, 'create', 'Appointment', a.id, null, a, tx);
    return a;
  });
  void notifyAppointment(appt.id, 'CONFIRM');
  clearCache('doctors:');
  return appointmentDetails(appt.id);
}

/** Time slots for a service that does not need a doctor. */
export async function serviceSlots(serviceId: number, date: string) {
  const svc = await prisma.service.findUnique({ where: { id: serviceId } });
  if (!svc || !svc.isActive) throw notFound('Service not found');
  const s = await getSettings();
  const closure = await getClosure(date);
  let open = s.serviceOpenFrom;
  let close = s.serviceOpenTo;
  if (closure && closure.closesOPD && closure.closureType === 'FULL_DAY') return { service: svc, closed: true, slots: [], dayBooked: 0 };
  if (closure?.closureType === 'SPECIAL_HOURS' && closure.openFrom && closure.openTo) {
    open = closure.openFrom > open ? closure.openFrom : open;
    close = closure.openTo < close ? closure.openTo : close;
  }
  const times: string[] = [];
  for (let m = toMinutes(open); m + svc.durationMin <= toMinutes(close); m += svc.durationMin) times.push(fromMinutes(m));
  const perSlot = Math.max(1, Math.ceil(svc.dailyLimit / Math.max(1, times.length)));
  const booked = await prisma.appointment.groupBy({
    by: ['timeSlot'],
    where: { serviceId, bookingDate: dateOnly(date), sessionId: null, status: { not: 'CANCELLED' } },
    _count: { _all: true },
  });
  const counts = new Map(booked.map((b) => [b.timeSlot, b._count._all]));
  const dayBooked = booked.reduce((n, b) => n + b._count._all, 0);
  const today = todayStr();
  const now = hm();
  const slots = times.map((t) => {
    const used = counts.get(t) ?? 0;
    const past = date < today || (date === today && t <= now);
    return { time: t, free: past || dayBooked >= svc.dailyLimit ? 0 : Math.max(0, perSlot - used), past };
  });
  return { service: svc, closed: false, slots, dayBooked };
}

/** Book a service (lab test, scan...) that has no doctor session. */
export async function bookService(input: BookBase & { serviceId: number; date: string; timeSlot: string }) {
  await checkOnlineBookingLimit(input);
  const svc = await prisma.service.findUnique({ where: { id: input.serviceId } });
  if (!svc || !svc.isActive) throw notFound('Service not found');
  if (svc.needsDoctor) throw badRequest('This service needs a doctor session. Choose a session instead.');
  if (ONLINE.includes(input.channel) && !svc.isOnlineBookable) throw conflict('This service can only be booked at the hospital');
  const closure = await getClosure(input.date);
  if (ONLINE.includes(input.channel) && closureBlocks(closure, 'online')) throw conflict('Online booking is closed for this date');
  const appt = await prisma.$transaction(async (tx) => {
    // lock the service row so the slot count is exact
    await tx.$queryRaw`SELECT id FROM "Service" WHERE id = ${svc.id} FOR UPDATE`;
    const { slots, closed } = await serviceSlots(svc.id, input.date);
    if (closed) throw conflict('The hospital is closed on this date');
    const slot = slots.find((s) => s.time === input.timeSlot);
    if (!slot) throw badRequest('Choose a valid time');
    if (slot.free <= 0) throw conflict('This time is full. Please choose another time.');
    const dup = await tx.appointment.findFirst({
      where: { patientId: input.patientId, serviceId: svc.id, bookingDate: dateOnly(input.date), status: { not: 'CANCELLED' } },
    });
    if (dup) throw conflict(`You already booked this service on ${input.date} (Ref ${dup.referenceNo})`);
    const countToday = await tx.appointment.count({ where: { serviceId: svc.id, bookingDate: dateOnly(input.date), sessionId: null } });
    const created = await tx.appointment.create({
      data: {
        referenceNo: `TMP-${Date.now()}-${Math.random()}`,
        patientId: input.patientId, serviceId: svc.id, bookedByUserId: input.bookedByUserId ?? null,
        chatSessionId: input.chatSessionId ?? null, appointmentNo: countToday + 1, bookingDate: dateOnly(input.date),
        timeSlot: input.timeSlot, bookingChannel: input.channel, price: svc.price, doctorSharePercent: svc.doctorSharePercent,
        notes: input.notes,
      },
    });
    const a = await tx.appointment.update({ where: { id: created.id }, data: { referenceNo: refFor(created.id) } });
    if (input.bookedByUserId) await audit(input.bookedByUserId, 'create', 'Appointment', a.id, null, a, tx);
    return a;
  });
  void notifyAppointment(appt.id, 'CONFIRM');
  clearCache('doctors:');
  return appointmentDetails(appt.id);
}

/** Cancel an appointment and free the number. */
export async function cancelAppointment(id: number, opts: { byUserId?: number; byPatientId?: number; reason?: string; notify?: boolean }) {
  const a = await prisma.appointment.findUnique({ where: { id }, include: { session: true, payments: true } });
  if (!a) throw notFound('Booking not found');
  if (opts.byPatientId && a.patientId !== opts.byPatientId) throw notFound('Booking not found');
  if (a.status === 'CANCELLED') return appointmentDetails(id);
  if (!['BOOKED', 'CHECKED_IN'].includes(a.status)) throw conflict('This booking can no longer be cancelled');
  if (opts.byPatientId) {
    const s = await getSettings();
    const start = a.session ? a.session.startTime : a.timeSlot ?? '00:00';
    const date = dateStr(a.bookingDate);
    const startAt = new Date(`${date}T${start}:00+05:30`).getTime();
    if (startAt - Date.now() < Number(s.cancelCutoffHours) * 3600_000) {
      throw conflict(`Bookings can be cancelled online up to ${s.cancelCutoffHours} hours before. Please call the hospital.`);
    }
    if (a.payments.some((p) => p.status === 'PAID')) throw conflict('This booking is already paid. Please contact the counter for a refund.');
  }
  await prisma.$transaction(async (tx) => {
    const upd = await tx.appointment.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: opts.reason ?? null },
    });
    if (opts.byUserId) await audit(opts.byUserId, 'cancel', 'Appointment', id, a, upd, tx);
  });
  if (opts.notify !== false) void notifyAppointment(id, 'CANCEL', { reason: opts.reason ?? '' });
  clearCache('doctors:');
  return appointmentDetails(id);
}

export const appointmentInclude = {
  patient: { select: { id: true, fullName: true, phone: true, email: true, preferredLanguage: true, nic: true } },
  service: { select: { id: true, name: true, nameSi: true, nameTa: true, category: true, preparation: true } },
  session: {
    include: {
      doctor: { select: { id: true, title: true, fullName: true, avgConsultMins: true, photoUrl: true, specialty: { select: { id: true, nameEn: true, nameSi: true, nameTa: true } } } },
    },
  },
  payments: { select: { id: true, receiptNo: true, amount: true, status: true, method: true, paidAt: true } },
  bookedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.AppointmentInclude;

export type AppointmentFull = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

export function shapeAppointment(a: AppointmentFull) {
  const paid = a.payments.some((p) => p.status === 'PAID');
  return {
    id: a.id,
    referenceNo: a.referenceNo,
    appointmentNo: a.appointmentNo,
    date: dateStr(a.bookingDate),
    time: a.session ? estimatedTime(a.session.startTime, a.appointmentNo, a.session.doctor.avgConsultMins) : a.timeSlot,
    sessionStart: a.session?.startTime ?? null,
    roomNo: a.session?.roomNo ?? null,
    status: a.status,
    bookingChannel: a.bookingChannel,
    price: Number(a.price),
    paymentStatus: paid ? 'PAID' : a.payments.some((p) => p.status === 'REFUNDED') ? 'REFUNDED' : 'UNPAID',
    createdAt: a.createdAt,
    patient: a.patient,
    doctor: a.session ? { ...a.session.doctor, specialty: a.session.doctor.specialty } : null,
    sessionId: a.sessionId,
    sessionStatus: a.session?.status ?? null,
    currentNo: a.session?.currentNo ?? null,
    service: a.service,
    bookedBy: a.bookedBy,
    payments: a.payments,
    cancelReason: a.cancelReason,
  };
}

export async function appointmentDetails(id: number) {
  const a = await prisma.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  return shapeAppointment(a);
}

/** Cancel every active booking of a session (doctor leave, closure, admin cancel). */
export async function cancelSession(sessionId: number, reason: string, byUserId?: number, type: 'CANCEL' | 'CLOSURE' = 'CANCEL') {
  const s = await prisma.channelSession.update({ where: { id: sessionId }, data: { status: 'CANCELLED', cancelReason: reason } });
  const appts = await prisma.appointment.findMany({ where: { sessionId, status: { in: ['BOOKED', 'CHECKED_IN'] } } });
  for (const a of appts) {
    await prisma.appointment.update({ where: { id: a.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason } });
    void notifyAppointment(a.id, type, { reason, date: dateStr(s.sessionDate) });
  }
  if (byUserId) await audit(byUserId, 'cancel', 'ChannelSession', sessionId, null, { reason, cancelledBookings: appts.length });
  return appts.length;
}
