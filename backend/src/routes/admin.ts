import { clearCache } from '../lib/cache.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { forgetStaff, requireStaff, staff } from '../middleware/auth.js';
import { body, idParam, parseQuery, zDate, zPassword, zPhotoUrl, zTime } from '../middleware/validate.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { addDays, dateOnly, dateStr, localDayRange, localHour, localWeekday, todayStr, ymd } from '../lib/dates.js';
import { audit } from '../lib/audit.js';
import { num, r2 } from '../lib/money.js';
import { cancelSession, appointmentInclude, shapeAppointment } from '../services/booking.js';
import { ensureSessions, ensureUpcomingSessions } from '../services/sessions.js';
import { closureBlocks } from '../services/closures.js';
import { getSettings, setSettings, DEFAULT_SETTINGS } from '../lib/settings.js';
import { invalidateIndex } from '../services/chatbot/rag.js';
import { paymentInclude, shapePayment } from './cashier.js';
import { activeModel, mlFetch, mlHealth, retrainFromHistory } from '../services/ml.js';
import { openSessionsToday, queueState } from '../services/queue.js';
import { config } from '../config.js';
import { getProvider } from '../services/llm/index.js';

export const adminRouter = Router();
adminRouter.use(requireStaff('ADMIN')); // ADMIN only
// any change by an admin (doctor, schedule, leave, closure...) can change what patients see
adminRouter.use((req, _res, next) => {
  if (req.method !== 'GET') clearCache();
  next();
});

const pct = z.number().min(0).max(100);

// ---------- Overview dashboard ----------

adminRouter.get('/overview', async (_req, res) => {
  await ensureUpcomingSessions();
  const today = todayStr();
  const lastWeek = addDays(today, -7);
  const [todayAppts, lastWeekCount, byChannel, leavePending, smsFailed, handovers, opdSessions, doctorsOnDuty, leaveToday] = await Promise.all([
    prisma.appointment.findMany({ where: { bookingDate: dateOnly(today) }, include: appointmentInclude, orderBy: [{ sessionId: 'asc' }, { appointmentNo: 'asc' }] }),
    prisma.appointment.count({ where: { bookingDate: dateOnly(lastWeek), status: { not: 'CANCELLED' } } }),
    prisma.appointment.groupBy({ by: ['bookingChannel'], where: { createdAt: localDayRange(today) }, _count: { _all: true } }),
    prisma.doctorLeave.findMany({ where: { status: 'PENDING' }, include: { doctor: { select: { title: true, fullName: true } } } }),
    prisma.notification.count({ where: { status: 'FAILED', createdAt: { gte: new Date(Date.now() - 48 * 3600_000) } } }),
    prisma.chatSession.count({ where: { state: { path: ['handedOver'], equals: true }, startedAt: { gte: new Date(Date.now() - 7 * 24 * 3600_000) } } }),
    openSessionsToday(),
    prisma.channelSession.findMany({ where: { sessionDate: dateOnly(today), status: { not: 'CANCELLED' } }, distinct: ['doctorId'], select: { doctorId: true } }),
    prisma.doctorLeave.count({ where: { status: 'APPROVED', fromDate: { lte: dateOnly(today) }, toDate: { gte: dateOnly(today) } } }),
  ]);
  const opd = await Promise.all(opdSessions.map((s) => queueState(s.id)));
  const active = todayAppts.filter((a) => a.status !== 'CANCELLED');
  const waiting = opd.reduce((n, s) => n + s.stats.waitingCount, 0);
  const avgWait = opd.length ? Math.round(opd.reduce((n, s) => n + s.stats.newArrivalWaitMins, 0) / opd.length) : null;
  res.json({
    today,
    cards: {
      appointmentsToday: active.length,
      appointmentsLastWeek: lastWeekCount,
      opdWaiting: waiting,
      opdCounters: opd.reduce((n, s) => n + s.session.doctorsOnDuty, 0),
      predictedAvgWait: avgWait,
      doctorsOnDuty: doctorsOnDuty.length,
      doctorsOnLeave: leaveToday,
    },
    appointments: todayAppts.slice(0, 12).map(shapeAppointment),
    byChannel: Object.fromEntries(byChannel.map((c) => [c.bookingChannel, c._count._all])),
    actions: {
      leaveRequests: leavePending.map((l) => `${l.doctor.title} ${l.doctor.fullName}`),
      smsFailed,
      chatHandovers: handovers,
    },
    opd: opd.map((s) => ({ department: s.session.department, sessionId: s.session.id, nowServing: s.nowServing.map((n) => n.token), waiting: s.stats.waitingCount, waitMins: s.stats.newArrivalWaitMins, modelVersion: s.stats.modelVersion })),
  });
});

// ---------- Specialties ----------

const specialtyInput = z.object({
  nameEn: z.string().min(2).max(80), nameSi: z.string().min(1).max(80), nameTa: z.string().min(1).max(80),
  description: z.string().max(500).optional(), keywords: z.string().max(3000).optional(),
});

adminRouter.get('/specialties', async (_req, res) => {
  res.json(await prisma.specialty.findMany({ orderBy: { nameEn: 'asc' }, include: { _count: { select: { doctors: true } } } }));
});
adminRouter.post('/specialties', body(specialtyInput), async (req, res) => {
  const s = await prisma.specialty.create({ data: req.body });
  await audit(staff(req).userId, 'create', 'Specialty', s.id, null, s);
  res.status(201).json(s);
});
adminRouter.put('/specialties/:id', body(specialtyInput.partial()), async (req, res) => {
  const id = idParam(req.params.id);
  const old = await prisma.specialty.findUniqueOrThrow({ where: { id } });
  const s = await prisma.specialty.update({ where: { id }, data: req.body });
  await audit(staff(req).userId, 'update', 'Specialty', id, old, s);
  res.json(s);
});

// ---------- Doctors and schedules ----------

const doctorInput = z.object({
  title: z.string().max(20).default('Dr.'),
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().optional(),
  password: zPassword.optional(),
  specialtyId: z.number().int(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  slmcRegNo: z.string().min(2).max(30),
  qualifications: z.string().min(2).max(300),
  experienceYears: z.number().int().min(0).max(70).default(0),
  photoUrl: zPhotoUrl.optional().or(z.literal('')),
  bioEn: z.string().max(2000).optional(), bioSi: z.string().max(2000).optional(), bioTa: z.string().max(2000).optional(),
  languagesSpoken: z.array(z.enum(['si', 'en', 'ta'])).min(1).default(['si', 'en']),
  channelingPrice: z.number().min(0),
  doctorSharePercent: pct,
  avgConsultMins: z.number().int().min(3).max(60).default(10),
  isActive: z.boolean().default(true),
  isVisibleToPatients: z.boolean().default(true),
});

adminRouter.get('/doctors', async (_req, res) => {
  const list = await prisma.doctor.findMany({
    include: { specialty: true, schedules: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] }, user: { select: { email: true, phone: true, isActive: true } } },
    orderBy: { fullName: 'asc' },
  });
  res.json(list.map((d) => ({ ...d, channelingPrice: num(d.channelingPrice), doctorSharePercent: num(d.doctorSharePercent) })));
});

adminRouter.post('/doctors', body(doctorInput), async (req, res) => {
  const b = req.body as z.infer<typeof doctorInput>;
  const email = b.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw conflict('This email is already used');
  const password = b.password ?? `Sahana@${Math.floor(1000 + Math.random() * 9000)}`;
  const d = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { fullName: `${b.title} ${b.fullName}`, email, phone: b.phone, role: 'DOCTOR', passwordHash: await bcrypt.hash(password, 10) } });
    const doc = await tx.doctor.create({
      data: {
        userId: user.id, specialtyId: b.specialtyId, title: b.title, fullName: b.fullName, gender: b.gender, slmcRegNo: b.slmcRegNo,
        qualifications: b.qualifications, experienceYears: b.experienceYears, photoUrl: b.photoUrl || null, bioEn: b.bioEn, bioSi: b.bioSi, bioTa: b.bioTa,
        languagesSpoken: b.languagesSpoken.join(','), channelingPrice: b.channelingPrice, doctorSharePercent: b.doctorSharePercent,
        avgConsultMins: b.avgConsultMins, isActive: b.isActive, isVisibleToPatients: b.isVisibleToPatients,
      },
    });
    await audit(staff(req).userId, 'create', 'Doctor', doc.id, null, doc, tx);
    return doc;
  });
  res.status(201).json({ ...d, temporaryPassword: b.password ? undefined : password });
});

adminRouter.put('/doctors/:id', body(doctorInput.partial().omit({ password: true })), async (req, res) => {
  const id = idParam(req.params.id);
  const b = req.body as Partial<z.infer<typeof doctorInput>>;
  const old = await prisma.doctor.findUnique({ where: { id } });
  if (!old) throw notFound();
  const { email, phone, languagesSpoken, photoUrl, ...rest } = b;
  const d = await prisma.$transaction(async (tx) => {
    if (email || phone !== undefined || rest.fullName || rest.title) {
      await tx.user.update({
        where: { id: old.userId },
        data: { ...(email ? { email: email.toLowerCase() } : {}), ...(phone !== undefined ? { phone } : {}), fullName: `${rest.title ?? old.title} ${rest.fullName ?? old.fullName}` },
      });
    }
    if (rest.isActive !== undefined) await tx.user.update({ where: { id: old.userId }, data: { isActive: rest.isActive } });
    forgetStaff(old.userId);
    const upd = await tx.doctor.update({
      where: { id },
      data: { ...rest, ...(languagesSpoken ? { languagesSpoken: languagesSpoken.join(',') } : {}), ...(photoUrl !== undefined ? { photoUrl: photoUrl || null } : {}), profileUpdatedAt: new Date() },
    });
    await audit(staff(req).userId, 'update', 'Doctor', id, old, upd, tx);
    return upd;
  });
  res.json(d);
});

const scheduleInput = z.object({
  dayOfWeek: z.number().int().min(0).max(6), startTime: zTime, endTime: zTime, roomNo: z.string().min(1).max(20),
  maxPatients: z.number().int().min(1).max(200), isActive: z.boolean().default(true),
});

adminRouter.post('/doctors/:id/schedules', body(scheduleInput), async (req, res) => {
  const doctorId = idParam(req.params.id);
  if (req.body.endTime <= req.body.startTime) throw badRequest('End time must be after start time');
  const s = await prisma.doctorSchedule.create({ data: { ...req.body, doctorId } });
  await audit(staff(req).userId, 'create', 'DoctorSchedule', s.id, null, s);
  await ensureUpcomingSessions(true);
  res.status(201).json(s);
});

adminRouter.put('/schedules/:id', body(scheduleInput.partial()), async (req, res) => {
  const id = idParam(req.params.id);
  const old = await prisma.doctorSchedule.findUniqueOrThrow({ where: { id } });
  const s = await prisma.doctorSchedule.update({ where: { id }, data: req.body });
  // future sessions with no bookings follow the new timetable
  const future = await prisma.channelSession.findMany({ where: { scheduleId: id, sessionDate: { gte: dateOnly(todayStr()) }, bookedCount: 0 } });
  await prisma.channelSession.deleteMany({ where: { id: { in: future.map((f) => f.id) } } });
  // sessions that already have bookings keep their time but get the new limit and room
  await prisma.channelSession.updateMany({
    where: { scheduleId: id, sessionDate: { gte: dateOnly(todayStr()) }, bookedCount: { gt: 0 } },
    data: { maxPatients: s.maxPatients, roomNo: s.roomNo },
  });
  if (!s.isActive) await prisma.channelSession.deleteMany({ where: { scheduleId: id, sessionDate: { gte: dateOnly(todayStr()) }, bookedCount: 0 } });
  await audit(staff(req).userId, 'update', 'DoctorSchedule', id, old, s);
  await ensureUpcomingSessions(true);
  res.json(s);
});

adminRouter.delete('/schedules/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const old = await prisma.doctorSchedule.findUniqueOrThrow({ where: { id } });
  await prisma.channelSession.deleteMany({ where: { scheduleId: id, sessionDate: { gte: dateOnly(todayStr()) }, bookedCount: 0 } });
  await prisma.doctorSchedule.update({ where: { id }, data: { isActive: false } });
  await audit(staff(req).userId, 'deactivate', 'DoctorSchedule', id, old, null);
  res.json({ ok: true });
});

/** One-off extra session or cancel a session. */
adminRouter.post(
  '/sessions',
  body(z.object({ doctorId: z.number().int(), date: zDate, startTime: zTime, endTime: zTime, roomNo: z.string(), maxPatients: z.number().int().min(1).max(200) })),
  async (req, res) => {
    const b = req.body;
    const s = await prisma.channelSession.create({ data: { doctorId: b.doctorId, sessionDate: dateOnly(b.date), startTime: b.startTime, endTime: b.endTime, roomNo: b.roomNo, maxPatients: b.maxPatients } });
    await audit(staff(req).userId, 'create', 'ChannelSession', s.id, null, s);
    res.status(201).json(s);
  },
);

adminRouter.post('/sessions/:id/cancel', body(z.object({ reason: z.string().min(3).max(200) })), async (req, res) => {
  const n = await cancelSession(idParam(req.params.id), req.body.reason, staff(req).userId);
  res.json({ cancelledBookings: n });
});

// ---------- Services ----------

const serviceInput = z.object({
  name: z.string().min(2).max(100), nameSi: z.string().min(1).max(100), nameTa: z.string().min(1).max(100),
  description: z.string().max(500).optional(), category: z.enum(['LAB', 'SCAN', 'PROCEDURE', 'OTHER']),
  price: z.number().min(0), doctorSharePercent: pct.default(0), durationMin: z.number().int().min(5).max(240).default(15),
  dailyLimit: z.number().int().min(1).max(1000).default(40), isOnlineBookable: z.boolean().default(true),
  needsDoctor: z.boolean().default(false), preparation: z.string().max(500).optional(), isActive: z.boolean().default(true),
});

adminRouter.get('/services', async (_req, res) => {
  const list = await prisma.service.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  res.json(list.map((s) => ({ ...s, price: num(s.price), doctorSharePercent: num(s.doctorSharePercent) })));
});
adminRouter.post('/services', body(serviceInput), async (req, res) => {
  const s = await prisma.service.create({ data: { ...req.body, createdByUserId: staff(req).userId } });
  await audit(staff(req).userId, 'create', 'Service', s.id, null, s);
  res.status(201).json(s);
});
adminRouter.put('/services/:id', body(serviceInput.partial()), async (req, res) => {
  const id = idParam(req.params.id);
  const old = await prisma.service.findUniqueOrThrow({ where: { id } });
  const s = await prisma.service.update({ where: { id }, data: req.body });
  await audit(staff(req).userId, 'update', 'Service', id, old, s);
  res.json(s);
});

// ---------- Calendar and closures ----------

const closureInput = z.object({
  closureDate: zDate, reason: z.string().min(2).max(200), closureType: z.enum(['FULL_DAY', 'SPECIAL_HOURS']).default('FULL_DAY'),
  openFrom: zTime.optional(), openTo: zTime.optional(), closesChanneling: z.boolean().default(true), closesOPD: z.boolean().default(true),
  closesOnlineBooking: z.boolean().default(true), isPoya: z.boolean().default(false),
});

adminRouter.get('/closures', async (req, res) => {
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional() }), req.query);
  const from = q.from ?? addDays(todayStr(), -30);
  const list = await prisma.hospitalClosure.findMany({
    where: { closureDate: { gte: dateOnly(from), lte: dateOnly(q.to ?? addDays(from, 400)) } },
    orderBy: { closureDate: 'asc' },
    include: { createdBy: { select: { fullName: true } } },
  });
  res.json(list.map((c) => ({ ...c, closureDate: dateStr(c.closureDate) })));
});

/** How many bookings a closure would cancel (shown before saving). */
adminRouter.post('/closures/preview', body(closureInput), async (req, res) => {
  const affected = await affectedByClosure(req.body);
  res.json({ sessions: affected.length, bookings: affected.reduce((n, s) => n + s.active, 0) });
});

async function affectedByClosure(c: z.infer<typeof closureInput>) {
  const sessions = await prisma.channelSession.findMany({
    where: { sessionDate: dateOnly(c.closureDate), status: { in: ['SCHEDULED', 'ONGOING'] } },
    include: { appointments: { where: { status: { in: ['BOOKED', 'CHECKED_IN'] } }, select: { id: true } } },
  });
  const fake = { ...c, id: 0, createdByUserId: 0, createdAt: new Date(), closureDate: dateOnly(c.closureDate), openFrom: c.openFrom ?? null, openTo: c.openTo ?? null };
  return sessions.filter((s) => closureBlocks(fake, 'channeling', s.startTime, s.endTime)).map((s) => ({ id: s.id, active: s.appointments.length }));
}

adminRouter.post('/closures', body(closureInput), async (req, res) => {
  const b = req.body as z.infer<typeof closureInput>;
  if (b.closureType === 'SPECIAL_HOURS' && (!b.openFrom || !b.openTo)) throw badRequest('Enter the special opening hours');
  const c = await prisma.hospitalClosure.create({
    data: { ...b, closureDate: dateOnly(b.closureDate), createdByUserId: staff(req).userId, openFrom: b.openFrom ?? null, openTo: b.openTo ?? null },
  });
  let cancelled = 0;
  for (const s of await affectedByClosure(b)) cancelled += await cancelSession(s.id, b.reason, staff(req).userId, 'CLOSURE');
  await audit(staff(req).userId, 'create', 'HospitalClosure', c.id, null, c);
  res.status(201).json({ ...c, closureDate: b.closureDate, cancelledBookings: cancelled });
});

adminRouter.delete('/closures/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const old = await prisma.hospitalClosure.findUniqueOrThrow({ where: { id } });
  await prisma.hospitalClosure.delete({ where: { id } });
  // sessions come back for that date (cancelled ones stay cancelled)
  await ensureSessions(dateStr(old.closureDate), dateStr(old.closureDate));
  await audit(staff(req).userId, 'delete', 'HospitalClosure', id, old, null);
  res.json({ ok: true });
});

// ---------- Leave requests ----------

adminRouter.get('/leaves', async (req, res) => {
  const q = parseQuery(z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() }), req.query);
  const list = await prisma.doctorLeave.findMany({
    where: q.status ? { status: q.status } : {},
    include: { doctor: { select: { id: true, title: true, fullName: true, specialty: { select: { nameEn: true } } } }, approvedBy: { select: { fullName: true } } },
    orderBy: [{ status: 'asc' }, { fromDate: 'asc' }],
  });
  const withCounts = await Promise.all(
    list.map(async (l) => ({
      ...l, fromDate: dateStr(l.fromDate), toDate: dateStr(l.toDate),
      affectedBookings: await prisma.appointment.count({
        where: { status: { in: ['BOOKED', 'CHECKED_IN'] }, session: { doctorId: l.doctorId, sessionDate: { gte: l.fromDate, lte: l.toDate } } },
      }),
    })),
  );
  res.json(withCounts);
});

adminRouter.post('/leaves/:id/decide', body(z.object({ approve: z.boolean() })), async (req, res) => {
  const id = idParam(req.params.id);
  const l = await prisma.doctorLeave.findUnique({ where: { id } });
  if (!l) throw notFound();
  if (l.status !== 'PENDING') throw conflict('Already decided');
  const upd = await prisma.doctorLeave.update({
    where: { id },
    data: { status: req.body.approve ? 'APPROVED' : 'REJECTED', approvedByUserId: staff(req).userId, decidedAt: new Date() },
  });
  let cancelled = 0;
  if (req.body.approve) {
    const sessions = await prisma.channelSession.findMany({
      where: { doctorId: l.doctorId, sessionDate: { gte: l.fromDate, lte: l.toDate }, status: { in: ['SCHEDULED', 'ONGOING'] } },
    });
    for (const s of sessions) cancelled += await cancelSession(s.id, 'Doctor on leave', staff(req).userId);
  }
  await audit(staff(req).userId, req.body.approve ? 'approve' : 'reject', 'DoctorLeave', id, l, upd);
  res.json({ ...upd, cancelledBookings: cancelled });
});

// ---------- Payments (all) and refunds ----------

adminRouter.get('/payments', async (req, res) => {
  const q = parseQuery(
    z.object({ from: zDate.optional(), to: zDate.optional(), status: z.string().optional(), cashierId: z.coerce.number().int().optional(), doctorId: z.coerce.number().int().optional(), q: z.string().optional(), page: z.coerce.number().int().min(1).default(1) }),
    req.query,
  );
  const from = q.from ?? todayStr();
  const where: Prisma.PaymentWhereInput = {
    paidAt: localDayRange(from, q.to ?? from),
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.cashierId ? { collectedByUserId: q.cashierId } : {}),
    ...(q.doctorId ? { appointment: { session: { doctorId: q.doctorId } } } : {}),
    ...(q.q ? { OR: [{ receiptNo: { contains: q.q, mode: 'insensitive' } }, { appointment: { referenceNo: { contains: q.q, mode: 'insensitive' } } }, { appointment: { patient: { fullName: { contains: q.q, mode: 'insensitive' } } } }] } : {}),
  };
  const [items, all, refunds, cashiers] = await Promise.all([
    prisma.payment.findMany({ where, include: paymentInclude, orderBy: { id: 'desc' }, skip: (q.page - 1) * 50, take: 50 }),
    prisma.payment.findMany({ where, select: { amount: true, status: true, method: true, collectedByUserId: true } }),
    prisma.payment.findMany({ where: { status: 'REFUND_REQUESTED' }, include: paymentInclude, orderBy: { id: 'asc' } }),
    prisma.cashierDayClose.findMany({ where: { closeDate: { gte: dateOnly(from), lte: dateOnly(q.to ?? from) } }, include: { user: { select: { fullName: true } } } }),
  ]);
  const kept = all.filter((p) => p.status !== 'REFUNDED');
  res.json({
    total: all.length,
    sum: r2(kept.reduce((n, p) => n + num(p.amount), 0)),
    cash: r2(kept.filter((p) => p.method === 'CASH').reduce((n, p) => n + num(p.amount), 0)),
    card: r2(kept.filter((p) => p.method === 'CARD').reduce((n, p) => n + num(p.amount), 0)),
    refunded: r2(all.filter((p) => p.status === 'REFUNDED').reduce((n, p) => n + num(p.amount), 0)),
    items: items.map((p) => shapePayment(p, true)),
    refundRequests: refunds.map((p) => shapePayment(p, true)),
    dayCloses: cashiers.map((c) => ({ cashier: c.user.fullName, date: dateStr(c.closeDate), cashCounted: num(c.cashCounted), systemCash: num(c.systemCash), difference: num(c.difference), note: c.note })),
  });
});

adminRouter.post('/payments/:id/refund', body(z.object({ approve: z.boolean() })), async (req, res) => {
  const id = idParam(req.params.id);
  const p = await prisma.payment.findUnique({ where: { id } });
  if (!p) throw notFound();
  if (p.status !== 'REFUND_REQUESTED') throw conflict('No refund was requested for this payment');
  if (p.settlementId) throw conflict('Already paid out to the doctor; adjust the next payout instead');
  const upd = await prisma.payment.update({
    where: { id },
    data: req.body.approve
      ? { status: 'REFUNDED', refundApprovedByUserId: staff(req).userId, refundedAt: new Date() }
      : { status: 'PAID', refundApprovedByUserId: staff(req).userId },
  });
  await audit(staff(req).userId, req.body.approve ? 'refund_approve' : 'refund_reject', 'Payment', id, p, upd);
  res.json(upd);
});

// ---------- Doctor payouts (settlements) ----------

adminRouter.get('/payouts', async (req, res) => {
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional() }), req.query);
  const to = q.to ?? todayStr();
  const from = q.from ?? to.slice(0, 8) + '01';
  const doctors = await prisma.doctor.findMany({ include: { specialty: { select: { nameEn: true } } }, orderBy: { fullName: 'asc' } });
  const pending = await prisma.payment.findMany({
    where: { settlementId: null, status: 'PAID', paidAt: localDayRange(from, to), appointment: { session: { isNot: null } } },
    select: { doctorFee: true, amount: true, appointment: { select: { session: { select: { doctorId: true } } } } },
  });
  const rows = doctors.map((d) => {
    const mine = pending.filter((p) => p.appointment?.session?.doctorId === d.id);
    return {
      doctorId: d.id, name: `${d.title} ${d.fullName}`, specialty: d.specialty.nameEn, patients: mine.length,
      collected: r2(mine.reduce((n, p) => n + num(p.amount), 0)), doctorFee: r2(mine.reduce((n, p) => n + num(p.doctorFee), 0)),
    };
  });
  const settlements = await prisma.doctorSettlement.findMany({
    include: { doctor: { select: { title: true, fullName: true } }, approvedBy: { select: { fullName: true } } },
    orderBy: { id: 'desc' },
    take: 50,
  });
  res.json({
    from, to,
    pending: rows.filter((r) => r.patients > 0),
    settlements: settlements.map((s) => ({ ...s, periodFrom: dateStr(s.periodFrom), periodTo: dateStr(s.periodTo), totalDoctorFee: num(s.totalDoctorFee), doctorName: `${s.doctor.title} ${s.doctor.fullName}` })),
  });
});

/** Create a settlement: links every unpaid-out payment of the doctor in the period, so nothing is paid twice. */
adminRouter.post('/payouts', body(z.object({ doctorId: z.number().int(), from: zDate, to: zDate })), async (req, res) => {
  const b = req.body;
  const s = await prisma.$transaction(async (tx) => {
    const payments = await tx.payment.findMany({
      where: { settlementId: null, status: 'PAID', paidAt: localDayRange(b.from, b.to), appointment: { session: { doctorId: b.doctorId } } },
    });
    if (!payments.length) throw conflict('Nothing to pay for this doctor in this period');
    const total = r2(payments.reduce((n, p) => n + num(p.doctorFee), 0));
    const settlement = await tx.doctorSettlement.create({
      data: { doctorId: b.doctorId, approvedByUserId: staff(req).userId, periodFrom: dateOnly(b.from), periodTo: dateOnly(b.to), patientCount: payments.length, totalDoctorFee: total },
    });
    await tx.payment.updateMany({ where: { id: { in: payments.map((p) => p.id) } }, data: { settlementId: settlement.id } });
    await audit(staff(req).userId, 'create', 'DoctorSettlement', settlement.id, null, settlement, tx);
    return settlement;
  });
  res.status(201).json(s);
});

adminRouter.post('/payouts/:id/paid', async (req, res) => {
  const id = idParam(req.params.id);
  const s = await prisma.doctorSettlement.findUniqueOrThrow({ where: { id } });
  if (s.status === 'PAID') throw conflict('Already marked paid');
  const upd = await prisma.doctorSettlement.update({ where: { id }, data: { status: 'PAID', paidAt: new Date() } });
  await audit(staff(req).userId, 'mark_paid', 'DoctorSettlement', id, s, upd);
  res.json(upd);
});

// ---------- Revenue and analytics ----------

adminRouter.get('/reports/revenue', async (req, res) => {
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional(), doctorId: z.coerce.number().int().optional() }), req.query);
  const to = q.to ?? todayStr();
  const from = q.from ?? to.slice(0, 8) + '01';
  const days = Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / 86400_000) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const docFilter: Prisma.PaymentWhereInput = q.doctorId ? { appointment: { session: { doctorId: q.doctorId } } } : {};
  const [payments, prev, appts, opdEntries, closures, settlements] = await Promise.all([
    prisma.payment.findMany({
      where: { status: { not: 'REFUNDED' }, paidAt: localDayRange(from, to), ...docFilter },
      include: { appointment: { include: { service: true, session: { include: { doctor: { include: { specialty: true } } } } } }, queueEntry: true },
    }),
    prisma.payment.aggregate({ where: { status: { not: 'REFUNDED' }, paidAt: localDayRange(prevFrom, prevTo), ...docFilter }, _sum: { amount: true } }),
    prisma.appointment.findMany({ where: { bookingDate: { gte: dateOnly(from), lte: dateOnly(to) }, status: { not: 'CANCELLED' } }, select: { bookingChannel: true, createdAt: true } }),
    prisma.opdQueueEntry.findMany({ where: { arrivalTime: localDayRange(from, to) }, select: { arrivalTime: true } }),
    prisma.hospitalClosure.findMany({ where: { closureDate: { gte: dateOnly(from), lte: dateOnly(to) } } }),
    prisma.doctorSettlement.findMany({ where: { periodTo: { gte: dateOnly(from) } }, select: { doctorId: true, status: true } }),
  ]);
  const total = r2(payments.reduce((n, p) => n + num(p.amount), 0));
  const doctorFees = r2(payments.reduce((n, p) => n + num(p.doctorFee), 0));

  const daily = new Map<string, { date: string; hospital: number; doctor: number }>();
  for (let d = from; d <= to; d = addDays(d, 1)) daily.set(d, { date: d, hospital: 0, doctor: 0 });
  const byDoctor = new Map<number | 'opd', { name: string; specialty: string; patients: number; collected: number; doctorFee: number; hospitalFee: number }>();
  const byService = new Map<string, number>();
  for (const p of payments) {
    const day = daily.get(ymd(p.paidAt));
    if (day) {
      day.hospital = r2(day.hospital + num(p.hospitalFee));
      day.doctor = r2(day.doctor + num(p.doctorFee));
    }
    const doc = p.appointment?.session?.doctor;
    const key: number | 'opd' | null = doc ? doc.id : p.queueEntryId ? 'opd' : null;
    if (key !== null) {
      const row = byDoctor.get(key) ?? { name: doc ? `${doc.title} ${doc.fullName}` : 'General OPD', specialty: doc ? doc.specialty.nameEn : 'OPD', patients: 0, collected: 0, doctorFee: 0, hospitalFee: 0 };
      row.patients++;
      row.collected = r2(row.collected + num(p.amount));
      row.doctorFee = r2(row.doctorFee + num(p.doctorFee));
      row.hospitalFee = r2(row.hospitalFee + num(p.hospitalFee));
      byDoctor.set(key, row);
    }
    const svc = p.appointment?.service ? p.appointment.service.name : p.appointment?.session ? 'Channeling consultation' : p.queueEntryId ? 'OPD consultation' : 'Other';
    byService.set(svc, r2((byService.get(svc) ?? 0) + num(p.amount)));
  }

  // peak times: bookings + OPD arrivals by weekday and hour
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const a of appts) heat[localWeekday(a.createdAt)][localHour(a.createdAt)]++;
  for (const e of opdEntries) heat[localWeekday(e.arrivalTime)][localHour(e.arrivalTime)]++;

  const channels: Record<string, number> = {};
  for (const a of appts) channels[a.bookingChannel] = (channels[a.bookingChannel] ?? 0) + 1;

  res.json({
    from, to,
    totals: {
      collected: total, hospitalIncome: r2(total - doctorFees), doctorFees, patients: payments.length,
      avgPerVisit: payments.length ? r2(total / payments.length) : 0,
      previousCollected: num(prev._sum.amount),
      doctorsToSettle: new Set(payments.filter((p) => !p.settlementId && p.appointment?.session).map((p) => p.appointment!.session!.doctorId)).size,
    },
    daily: [...daily.values()],
    closures: closures.map((c) => ({ date: dateStr(c.closureDate), reason: c.reason })),
    byDoctor: [...byDoctor.entries()]
      .map(([k, v]) => ({ doctorId: k === 'opd' ? null : k, ...v, settlement: k === 'opd' ? 'SALARIED' : settlements.some((s) => s.doctorId === k && s.status === 'PAID') ? 'SETTLED' : 'PENDING' }))
      .sort((a, b) => b.collected - a.collected),
    byService: [...byService.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    heatmap: heat,
    channels,
  });
});

// ---------- ML queue prediction dashboard ----------

adminRouter.get('/ml/dashboard', async (req, res) => {
  const q = parseQuery(z.object({ date: zDate.optional(), department: z.string().optional() }), req.query);
  const date = q.date ?? todayStr();
  const [model, health] = await Promise.all([activeModel(), mlHealth()]);
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const scored = await prisma.queuePrediction.findMany({ where: { predictedAt: { gte: since }, actualWaitMins: { not: null } }, select: { predictedWaitMins: true, actualWaitMins: true, queueEntryId: true, predictedAt: true } });
  // use the first prediction made for each patient (made when they joined)
  const first = new Map<number, (typeof scored)[number]>();
  for (const p of scored) if (!first.has(p.queueEntryId) || first.get(p.queueEntryId)!.predictedAt > p.predictedAt) first.set(p.queueEntryId, p);
  const errs = [...first.values()].map((p) => Math.abs(p.predictedWaitMins - (p.actualWaitMins ?? 0)));
  const mae = errs.length ? r2(errs.reduce((a, b) => a + b, 0) / errs.length) : model?.maeMinutes ?? null;
  const within10 = errs.length ? Math.round((errs.filter((e) => e <= 10).length / errs.length) * 100) : null;

  // predicted vs actual by hour for the chosen day
  const dayPreds = await prisma.queuePrediction.findMany({
    where: { queueEntry: { arrivalTime: localDayRange(date), ...(q.department ? { opdSession: { department: q.department } } : {}) } },
    include: { queueEntry: { select: { arrivalTime: true } } },
    orderBy: { predictedAt: 'asc' },
  });
  const byHour = new Map<number, { predicted: number[]; actual: number[] }>();
  const seen = new Set<number>();
  for (const p of dayPreds) {
    if (seen.has(p.queueEntryId)) continue;
    seen.add(p.queueEntryId);
    const h = localHour(p.queueEntry.arrivalTime);
    const row = byHour.get(h) ?? { predicted: [], actual: [] };
    row.predicted.push(p.predictedWaitMins);
    if (p.actualWaitMins !== null) row.actual.push(p.actualWaitMins);
    byHour.set(h, row);
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const hourly = Array.from({ length: 13 }, (_, i) => i + 7).map((h) => ({ hour: h, predicted: avg(byHour.get(h)?.predicted ?? []), actual: avg(byHour.get(h)?.actual ?? []) }));

  // forecast for the rest of the day from the ML service
  let forecast: { hour: number; predicted_wait: number }[] = [];
  try {
    const r = await mlFetch('/forecast', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ weekday: localWeekday(new Date(`${date}T12:00:00+05:30`)), doctors_on_duty: 1 }),
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok) forecast = ((await r.json()) as { hours: typeof forecast }).hours;
  } catch {
    /* ML service offline */
  }
  for (const h of hourly) {
    const f = forecast.find((x) => x.hour === h.hour);
    if (h.predicted === null && f) h.predicted = Math.round(f.predicted_wait);
  }
  const peak = [...hourly].filter((h) => h.predicted !== null).sort((a, b) => (b.predicted ?? 0) - (a.predicted ?? 0))[0] ?? null;
  const quiet = [...hourly].filter((h) => h.predicted !== null).sort((a, b) => (a.predicted ?? 0) - (b.predicted ?? 0))[0] ?? null;

  // busy hours heatmap: average real wait, last 4 weeks
  const entries = await prisma.opdQueueEntry.findMany({
    where: { arrivalTime: { gte: new Date(Date.now() - 28 * 24 * 3600_000) }, consultStartTime: { not: null } },
    select: { arrivalTime: true, consultStartTime: true },
  });
  const sums = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ s: 0, n: 0 })));
  for (const e of entries) {
    const cell = sums[localWeekday(e.arrivalTime)][localHour(e.arrivalTime)];
    cell.s += (e.consultStartTime!.getTime() - e.arrivalTime.getTime()) / 60000;
    cell.n++;
  }
  const heatmap = sums.map((row) => row.map((c) => (c.n ? Math.round(c.s / c.n) : null)));

  // departments right now
  const open = await openSessionsToday();
  const departments = await Promise.all(
    open.map(async (s) => {
      const st = await queueState(s.id);
      const w = st.stats.newArrivalWaitMins;
      return { sessionId: s.id, department: s.department, waiting: st.stats.waitingCount, predictedWait: w, status: w > 30 ? 'OVERLOADED' : w > 20 ? 'BUSY' : w < 10 ? 'QUIET' : 'NORMAL' };
    }),
  );
  const totalVisits = await prisma.opdQueueEntry.count({ where: { consultStartTime: { not: null } } });
  const suggestion =
    peak && (peak.predicted ?? 0) > 30
      ? `Open 1 more counter around ${peak.hour}:00 to keep the wait under 30 min.${quiet ? ` Quietest time is around ${quiet.hour}:00.` : ''}`
      : quiet
        ? `Waits look normal. Quietest time is around ${quiet.hour}:00.`
        : null;

  res.json({
    date,
    model: model ? { ...model, trainedAt: model.trainedAt } : null,
    service: health,
    totalVisits,
    cards: {
      predictedAvgWait: departments.length ? Math.round(departments.reduce((n, d) => n + d.predictedWait, 0) / departments.length) : null,
      inQueue: departments.reduce((n, d) => n + d.waiting, 0),
      mae, within10,
      peak: peak ? { hour: peak.hour, wait: peak.predicted } : null,
    },
    hourly, heatmap, departments, suggestion,
  });
});

/** Retrain the model on this hospital's own OPD history. */
adminRouter.post('/ml/retrain', async (req, res) => {
  const entries = await prisma.opdQueueEntry.findMany({
    where: { consultStartTime: { not: null } },
    include: { opdSession: true },
    orderBy: { arrivalTime: 'asc' },
    take: 50000,
  });
  if (entries.length < 50) throw badRequest(`Only ${entries.length} finished OPD visits in the database. Need at least 50 to retrain. You can also train from the CSV dataset in the ml-service folder.`);
  // rebuild the features as they were when each patient arrived
  const bySession = new Map<number, typeof entries>();
  for (const e of entries) bySession.set(e.opdSessionId, [...(bySession.get(e.opdSessionId) ?? []), e]);
  const rows: Record<string, number>[] = [];
  for (const list of bySession.values()) {
    for (const e of list) {
      const ahead = list.filter((o) => o.arrivalTime < e.arrivalTime && (!o.consultStartTime || o.consultStartTime > e.arrivalTime)).length;
      const recent = list.filter((o) => o.consultEndTime && o.consultEndTime < e.arrivalTime && o.consultStartTime).slice(-10);
      const avgConsult = recent.length >= 3 ? recent.reduce((n, o) => n + (o.consultEndTime!.getTime() - o.consultStartTime!.getTime()) / 60000, 0) / recent.length : 6;
      rows.push({
        patients_ahead: ahead, doctors_on_duty: e.opdSession.doctorsOnDuty, hour: localHour(e.arrivalTime), weekday: localWeekday(e.arrivalTime),
        avg_consult_mins: avgConsult, priority: e.priority === 'EMERGENCY' ? 2 : e.priority === 'NORMAL' ? 0 : 1, is_holiday: 0,
        arrivals_last_hour: list.filter((o) => o.arrivalTime <= e.arrivalTime && e.arrivalTime.getTime() - o.arrivalTime.getTime() < 3600_000).length,
        wait_mins: (e.consultStartTime!.getTime() - e.arrivalTime.getTime()) / 60000,
      });
    }
  }
  const m = await retrainFromHistory(rows);
  await audit(staff(req).userId, 'retrain', 'MlModel', m.id, null, m);
  res.json(m);
});

// ---------- Staff users ----------

adminRouter.get('/users', async (_req, res) => {
  const list = await prisma.user.findMany({ orderBy: [{ role: 'asc' }, { fullName: 'asc' }], include: { doctor: { select: { id: true } } } });
  res.json(list.map(({ passwordHash: _p, ...u }) => u));
});

adminRouter.post(
  '/users',
  body(z.object({ fullName: z.string().min(2), email: z.string().email(), phone: z.string().optional(), role: z.enum(['ADMIN', 'RECEPTIONIST', 'CASHIER']), password: zPassword })),
  async (req, res) => {
    const b = req.body;
    const u = await prisma.user.create({ data: { fullName: b.fullName, email: b.email.toLowerCase(), phone: b.phone, role: b.role, passwordHash: await bcrypt.hash(b.password, 10) } });
    await audit(staff(req).userId, 'create', 'User', u.id, null, u);
    const { passwordHash: _p, ...safe } = u;
    res.status(201).json(safe);
  },
);

adminRouter.put(
  '/users/:id',
  body(z.object({ fullName: z.string().min(2).optional(), phone: z.string().optional(), role: z.enum(['ADMIN', 'RECEPTIONIST', 'CASHIER']).optional(), isActive: z.boolean().optional(), password: zPassword.optional() })),
  async (req, res) => {
    const id = idParam(req.params.id);
    const old = await prisma.user.findUniqueOrThrow({ where: { id } });
    if (id === staff(req).userId && (req.body.isActive === false || (req.body.role && req.body.role !== 'ADMIN'))) throw badRequest('You cannot remove your own admin access');
    if (old.role === 'DOCTOR' && req.body.role) throw badRequest('Change doctors from Doctors & Schedules');
    const { password, ...rest } = req.body;
    const u = await prisma.user.update({ where: { id }, data: { ...rest, ...(password ? { passwordHash: await bcrypt.hash(password, 10), passwordChangedAt: new Date(Math.floor(Date.now() / 1000) * 1000) } : {}) } });
    forgetStaff(id);
    await audit(staff(req).userId, password ? 'update_with_password' : 'update', 'User', id, old, u);
    const { passwordHash: _p, ...safe } = u;
    res.json(safe);
  },
);

// ---------- AI chatbot: knowledge base, stats, conversations ----------

const docInput = z.object({ title: z.string().min(2).max(200), content: z.string().min(10).max(200_000), language: z.enum(['si', 'en', 'ta']).default('en'), specialtyId: z.number().int().nullable().optional() });

adminRouter.get('/knowledge', async (_req, res) => {
  const list = await prisma.knowledgeDocument.findMany({ orderBy: { updatedAt: 'desc' }, include: { uploadedBy: { select: { fullName: true } }, specialty: { select: { nameEn: true } } } });
  res.json(list.map((d) => ({ ...d, size: d.content.length, content: undefined, preview: d.content.slice(0, 200) })));
});
adminRouter.get('/knowledge/:id', async (req, res) => {
  res.json(await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: idParam(req.params.id) } }));
});
adminRouter.post('/knowledge', body(docInput), async (req, res) => {
  const d = await prisma.knowledgeDocument.create({ data: { ...req.body, uploadedByUserId: staff(req).userId } });
  invalidateIndex();
  await audit(staff(req).userId, 'create', 'KnowledgeDocument', d.id, null, { title: d.title });
  res.status(201).json(d);
});
adminRouter.put('/knowledge/:id', body(docInput.partial()), async (req, res) => {
  const id = idParam(req.params.id);
  const d = await prisma.knowledgeDocument.update({ where: { id }, data: req.body });
  invalidateIndex();
  await audit(staff(req).userId, 'update', 'KnowledgeDocument', id, null, { title: d.title });
  res.json(d);
});
adminRouter.delete('/knowledge/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const d = await prisma.knowledgeDocument.delete({ where: { id } });
  invalidateIndex();
  await audit(staff(req).userId, 'delete', 'KnowledgeDocument', id, { title: d.title }, null);
  res.json({ ok: true });
});
adminRouter.post('/knowledge/reindex', async (_req, res) => {
  invalidateIndex();
  res.json({ ok: true });
});

adminRouter.get('/chatbot/stats', async (_req, res) => {
  const range = localDayRange(todayStr());
  const yesterday = localDayRange(addDays(todayStr(), -1));
  const [today, yday, chatBookings, allBookings, voice, handovers] = await Promise.all([
    prisma.chatSession.count({ where: { startedAt: range, messages: { some: {} } } }),
    prisma.chatSession.count({ where: { startedAt: yesterday, messages: { some: {} } } }),
    prisma.appointment.count({ where: { createdAt: range, bookingChannel: 'CHATBOT' } }),
    prisma.appointment.count({ where: { createdAt: range } }),
    prisma.appointment.findMany({ where: { createdAt: range, bookingChannel: 'VOICE' }, select: { chatSession: { select: { language: true } } } }),
    prisma.chatSession.count({ where: { state: { path: ['handedOver'], equals: true }, startedAt: { gte: new Date(Date.now() - 7 * 24 * 3600_000) } } }),
  ]);
  const voiceByLang: Record<string, number> = {};
  for (const v of voice) voiceByLang[v.chatSession?.language ?? 'en'] = (voiceByLang[v.chatSession?.language ?? 'en'] ?? 0) + 1;
  res.json({ conversationsToday: today, conversationsYesterday: yday, chatBookings, allBookings, voiceBookings: voice.length, voiceByLang, handovers, provider: getProvider().name, model: getProvider().name === 'anthropic' ? config.llm.model : null });
});

adminRouter.get('/chatbot/conversations', async (req, res) => {
  const q = parseQuery(z.object({ filter: z.enum(['all', 'booked', 'handover', 'emergency']).default('all'), page: z.coerce.number().int().min(1).default(1) }), req.query);
  const where: Prisma.ChatSessionWhereInput = {
    messages: { some: {} },
    startedAt: { gte: new Date(Date.now() - 90 * 24 * 3600_000) },
    ...(q.filter === 'booked' ? { appointments: { some: {} } } : {}),
    ...(q.filter === 'handover' ? { state: { path: ['handedOver'], equals: true } } : {}),
    ...(q.filter === 'emergency' ? { messages: { some: { detectedIntent: 'emergency' } } } : {}),
  };
  const list = await prisma.chatSession.findMany({
    where, orderBy: { startedAt: 'desc' }, skip: (q.page - 1) * 20, take: 20,
    include: {
      patient: { select: { fullName: true, phone: true } },
      messages: { orderBy: { id: 'asc' }, select: { sender: true, messageText: true, detectedIntent: true, createdAt: true } },
      appointments: { select: { referenceNo: true, session: { select: { doctor: { select: { fullName: true } } } } } },
    },
  });
  res.json(
    list.map((s) => {
      const state = (s.state as { handedOver?: boolean; handoverReason?: string } | null) ?? {};
      const intents = s.messages.map((m) => m.detectedIntent).filter(Boolean);
      return {
        id: s.id, startedAt: s.startedAt, language: s.language, inputMode: s.inputMode, provider: s.provider, patient: s.patient,
        firstMessage: s.messages.find((m) => m.sender === 'PATIENT')?.messageText ?? '',
        outcome: s.appointments.length ? 'BOOKED' : state.handedOver ? 'HANDOVER' : intents.includes('emergency') ? 'EMERGENCY' : intents.includes('queue_status') ? 'QUEUE' : 'CHAT',
        bookedWith: s.appointments[0]?.session?.doctor.fullName ?? null,
        handoverReason: state.handoverReason ?? null,
        messages: s.messages,
      };
    }),
  );
});

// ---------- Settings and audit log ----------

adminRouter.get('/settings', async (_req, res) => {
  res.json({ settings: await getSettings(), defaults: DEFAULT_SETTINGS, system: { aiProvider: getProvider().name, aiModel: config.llm.model, smsProvider: config.sms.provider, emailConfigured: !!config.smtp.host, mlServiceUrl: config.mlServiceUrl } });
});

adminRouter.put('/settings', body(z.record(z.string(), z.unknown())), async (req, res) => {
  const old = await getSettings();
  await setSettings(req.body as never);
  const now = await getSettings();
  await audit(staff(req).userId, 'update', 'Setting', 'all', old, now);
  res.json(now);
});

/** Database backups made by ops/backup/backup.sh (read only). */
adminRouter.get('/backups', async (_req, res) => {
  const dir = process.env.BACKUP_DIR;
  if (!dir) return res.json({ configured: false, lastSuccess: null, files: [] });
  const files: { kind: string; name: string; sizeBytes: number; createdAt: string }[] = [];
  for (const kind of ['daily', 'weekly', 'monthly']) {
    const names = await fs.readdir(path.join(dir, kind)).catch(() => [] as string[]);
    for (const name of names.filter((n) => n.endsWith('.dump'))) {
      const st = await fs.stat(path.join(dir, kind, name));
      files.push({ kind, name, sizeBytes: st.size, createdAt: st.mtime.toISOString() });
    }
  }
  files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const lastSuccess = (await fs.readFile(path.join(dir, 'last_success'), 'utf8').catch(() => '')).trim() || null;
  res.json({ configured: true, lastSuccess, files });
});

adminRouter.get('/audit', async (req, res) => {
  const q = parseQuery(z.object({ table: z.string().optional(), userId: z.coerce.number().int().optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
  const where: Prisma.AuditLogWhereInput = { ...(q.table ? { tableName: q.table } : {}), ...(q.userId ? { userId: q.userId } : {}) };
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { id: 'desc' }, skip: (q.page - 1) * 50, take: 50, include: { user: { select: { fullName: true, role: true } } } }),
  ]);
  res.json({ total, items });
});
