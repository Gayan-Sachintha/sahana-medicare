import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireStaff, staff } from '../middleware/auth.js';
import { body, idParam, parseQuery, zDate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { addDays, dateOnly, dateStr, todayStr } from '../lib/dates.js';
import { appointmentInclude, shapeAppointment } from '../services/booking.js';
import { estimatedTime, ensureUpcomingSessions } from '../services/sessions.js';
import { audit } from '../lib/audit.js';
import { num, r2 } from '../lib/money.js';
import { liveSession, queueState } from '../services/queue.js';

export const doctorRouter = Router();
doctorRouter.use(requireStaff('DOCTOR'));

function myDoctorId(req: Parameters<Parameters<typeof doctorRouter.get>[1]>[0]) {
  const s = staff(req);
  if (s.role === 'ADMIN' && req.query.doctorId) return Number(req.query.doctorId);
  if (!s.doctorId) throw forbidden('This account is not linked to a doctor');
  return s.doctorId;
}

doctorRouter.get('/today', async (req, res) => {
  const doctorId = myDoctorId(req);
  await ensureUpcomingSessions();
  const today = todayStr();
  const sessions = await prisma.channelSession.findMany({
    where: { doctorId, sessionDate: dateOnly(today) },
    include: { appointments: { where: { status: { not: 'CANCELLED' } }, include: appointmentInclude, orderBy: { appointmentNo: 'asc' } } },
    orderBy: { startTime: 'asc' },
  });
  const upcoming = await prisma.channelSession.findMany({
    where: { doctorId, sessionDate: { gt: dateOnly(today), lte: dateOnly(addDays(today, 7)) }, status: { not: 'CANCELLED' } },
    orderBy: [{ sessionDate: 'asc' }, { startTime: 'asc' }],
    take: 6,
  });
  const opd = await liveSession();
  const opdState = opd && opd.doctorId === doctorId ? await queueState(opd.id) : null;
  res.json({
    date: today,
    sessions: sessions.map((s) => ({
      id: s.id, startTime: s.startTime, endTime: s.endTime, roomNo: s.roomNo, status: s.status, currentNo: s.currentNo, maxPatients: s.maxPatients,
      patients: s.appointments.map(shapeAppointment),
    })),
    upcoming: upcoming.map((s) => ({ id: s.id, date: dateStr(s.sessionDate), startTime: s.startTime, roomNo: s.roomNo, booked: s.bookedCount, maxPatients: s.maxPatients })),
    opd: opdState,
  });
});

doctorRouter.get('/sessions', async (req, res) => {
  const doctorId = myDoctorId(req);
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional() }), req.query);
  const from = q.from ?? todayStr();
  const list = await prisma.channelSession.findMany({
    where: { doctorId, sessionDate: { gte: dateOnly(from), lte: dateOnly(q.to ?? addDays(from, 30)) } },
    orderBy: [{ sessionDate: 'asc' }, { startTime: 'asc' }],
  });
  res.json(list.map((s) => ({ ...s, sessionDate: dateStr(s.sessionDate) })));
});

doctorRouter.get('/sessions/:id/patients', async (req, res) => {
  const doctorId = myDoctorId(req);
  const s = await prisma.channelSession.findUnique({
    where: { id: idParam(req.params.id) },
    include: { doctor: true, appointments: { include: { ...appointmentInclude, consultation: { select: { id: true } } }, orderBy: { appointmentNo: 'asc' } } },
  });
  if (!s || s.doctorId !== doctorId) throw notFound();
  res.json({
    session: { id: s.id, date: dateStr(s.sessionDate), startTime: s.startTime, endTime: s.endTime, roomNo: s.roomNo, status: s.status, currentNo: s.currentNo, maxPatients: s.maxPatients },
    patients: s.appointments.map((a) => ({ ...shapeAppointment(a), estimatedTime: estimatedTime(s.startTime, a.appointmentNo, s.doctor.avgConsultMins), hasConsultation: !!a.consultation })),
  });
});

/** Move to the next patient: finishes the one in the room and calls the next checked-in / booked number. */
doctorRouter.post('/sessions/:id/next', async (req, res) => {
  const doctorId = myDoctorId(req);
  const id = idParam(req.params.id);
  const s = await prisma.channelSession.findUnique({ where: { id }, include: { appointments: { orderBy: { appointmentNo: 'asc' } } } });
  if (!s || s.doctorId !== doctorId) throw notFound();
  if (s.status === 'CANCELLED') throw conflict('Session cancelled');
  await prisma.appointment.updateMany({ where: { sessionId: id, status: 'IN_CONSULTATION' }, data: { status: 'COMPLETED' } });
  const next = s.appointments.find((a) => a.appointmentNo > s.currentNo && ['CHECKED_IN', 'BOOKED'].includes(a.status));
  if (!next) {
    const done = await prisma.channelSession.update({ where: { id }, data: { status: 'COMPLETED' } });
    return res.json({ done: true, currentNo: done.currentNo });
  }
  await prisma.appointment.update({ where: { id: next.id }, data: { status: 'IN_CONSULTATION' } });
  const upd = await prisma.channelSession.update({ where: { id }, data: { currentNo: next.appointmentNo, status: 'ONGOING' } });
  res.json({ done: false, currentNo: upd.currentNo, appointmentId: next.id });
});

doctorRouter.get('/patients/:id/history', async (req, res) => {
  const doctorId = myDoctorId(req);
  const pid = idParam(req.params.id);
  // a doctor can only open patients who booked or queued with them
  const linked = await prisma.appointment.count({ where: { patientId: pid, session: { doctorId } } });
  const linkedOpd = await prisma.opdQueueEntry.count({ where: { patientId: pid, opdSession: { doctorId } } });
  if (!linked && !linkedOpd && staff(req).role !== 'ADMIN') throw forbidden('This patient has no visit with you');
  const p = await prisma.patient.findUnique({ where: { id: pid } });
  if (!p) throw notFound();
  const consultations = await prisma.consultation.findMany({
    where: { patientId: pid },
    include: { items: true, doctor: { select: { title: true, fullName: true, specialty: { select: { nameEn: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  const { passwordHash: _ph, ...patient } = p;
  res.json({
    patient: { ...patient, dateOfBirth: p.dateOfBirth ? dateStr(p.dateOfBirth) : null },
    consultations: consultations.map((c) => ({ ...c, followUpDate: c.followUpDate ? dateStr(c.followUpDate) : null })),
  });
});

const consultInput = z.object({
  appointmentId: z.number().int().optional(),
  queueEntryId: z.number().int().optional(),
  symptoms: z.string().max(2000).optional(),
  diagnosis: z.string().max(2000).optional(),
  doctorNotes: z.string().max(4000).optional(),
  followUpDate: zDate.optional().or(z.literal('')),
  items: z
    .array(z.object({ medicineName: z.string().min(1).max(120), dosage: z.string().max(60), frequency: z.string().max(60), durationDays: z.number().int().min(0).max(365) }))
    .max(30)
    .default([]),
});

/** Save (or update) the consultation and prescription for a visit. */
doctorRouter.post('/consultations', body(consultInput), async (req, res) => {
  const doctorId = myDoctorId(req);
  const b = req.body as z.infer<typeof consultInput>;
  if (!b.appointmentId === !b.queueEntryId) throw badRequest('Choose one visit');
  let patientId: number;
  if (b.appointmentId) {
    const a = await prisma.appointment.findUnique({ where: { id: b.appointmentId }, include: { session: true } });
    if (!a || a.session?.doctorId !== doctorId) throw notFound('Visit not found');
    patientId = a.patientId;
  } else {
    const e = await prisma.opdQueueEntry.findUnique({ where: { id: b.queueEntryId } });
    if (!e) throw notFound('Visit not found');
    patientId = e.patientId;
  }
  const data = {
    symptoms: b.symptoms, diagnosis: b.diagnosis, doctorNotes: b.doctorNotes,
    followUpDate: b.followUpDate ? dateOnly(b.followUpDate) : null,
  };
  const existing = await prisma.consultation.findFirst({ where: b.appointmentId ? { appointmentId: b.appointmentId } : { queueEntryId: b.queueEntryId } });
  const c = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.consultation.update({ where: { id: existing.id }, data })
      : await tx.consultation.create({ data: { ...data, doctorId, patientId, appointmentId: b.appointmentId, queueEntryId: b.queueEntryId } });
    await tx.prescriptionItem.deleteMany({ where: { consultationId: saved.id } });
    if (b.items.length) await tx.prescriptionItem.createMany({ data: b.items.map((i) => ({ ...i, consultationId: saved.id })) });
    if (b.appointmentId) await tx.appointment.update({ where: { id: b.appointmentId }, data: { status: 'COMPLETED' } });
    await audit(staff(req).userId, existing ? 'update' : 'create', 'Consultation', saved.id, existing, { ...data, items: b.items }, tx);
    return saved;
  });
  res.status(existing ? 200 : 201).json(await prisma.consultation.findUnique({ where: { id: c.id }, include: { items: true } }));
});

doctorRouter.get('/consultations/by-visit', async (req, res) => {
  const q = parseQuery(z.object({ appointmentId: z.coerce.number().int().optional(), queueEntryId: z.coerce.number().int().optional() }), req.query);
  const c = await prisma.consultation.findFirst({
    where: q.appointmentId ? { appointmentId: q.appointmentId, doctorId: myDoctorId(req) } : { queueEntryId: q.queueEntryId, doctorId: myDoctorId(req) },
    include: { items: true },
  });
  res.json(c ? { ...c, followUpDate: c.followUpDate ? dateStr(c.followUpDate) : null } : null);
});

// ---------- Own profile: the doctor may edit only these fields ----------

doctorRouter.get('/profile', async (req, res) => {
  const d = await prisma.doctor.findUniqueOrThrow({
    where: { id: myDoctorId(req) },
    include: { specialty: true, schedules: { where: { isActive: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] }, user: { select: { email: true, phone: true } } },
  });
  // fee settings are admin-only and are not shown here
  const { channelingPrice: _cp, doctorSharePercent: _ds, ...rest } = d;
  res.json(rest);
});

doctorRouter.put(
  '/profile',
  body(
    z.object({
      photoUrl: z.string().url().max(500).optional().or(z.literal('')),
      qualifications: z.string().min(2).max(300).optional(),
      experienceYears: z.number().int().min(0).max(70).optional(),
      bioEn: z.string().max(2000).optional(),
      bioSi: z.string().max(2000).optional(),
      bioTa: z.string().max(2000).optional(),
      languagesSpoken: z.array(z.enum(['si', 'en', 'ta'])).min(1).optional(),
      avgConsultMins: z.number().int().min(3).max(60).optional(),
    }),
  ),
  async (req, res) => {
    const id = myDoctorId(req);
    const old = await prisma.doctor.findUniqueOrThrow({ where: { id } });
    const b = req.body;
    const d = await prisma.doctor.update({
      where: { id },
      data: { ...b, photoUrl: b.photoUrl === '' ? null : b.photoUrl, languagesSpoken: b.languagesSpoken?.join(','), profileUpdatedAt: new Date() },
    });
    await audit(staff(req).userId, 'update_profile', 'Doctor', id, old, d);
    res.json({ ok: true });
  },
);

// ---------- Leave ----------

doctorRouter.get('/leaves', async (req, res) => {
  const list = await prisma.doctorLeave.findMany({ where: { doctorId: myDoctorId(req) }, orderBy: { fromDate: 'desc' }, include: { approvedBy: { select: { fullName: true } } } });
  res.json(list.map((l) => ({ ...l, fromDate: dateStr(l.fromDate), toDate: dateStr(l.toDate) })));
});

doctorRouter.post('/leaves', body(z.object({ fromDate: zDate, toDate: zDate, reason: z.string().min(3).max(300) })), async (req, res) => {
  const doctorId = myDoctorId(req);
  if (req.body.toDate < req.body.fromDate) throw badRequest('End date must be after start date');
  if (req.body.fromDate < todayStr()) throw badRequest('Leave cannot start in the past');
  const bookings = await prisma.appointment.count({
    where: { status: { in: ['BOOKED', 'CHECKED_IN'] }, session: { doctorId, sessionDate: { gte: dateOnly(req.body.fromDate), lte: dateOnly(req.body.toDate) } } },
  });
  const l = await prisma.doctorLeave.create({ data: { doctorId, fromDate: dateOnly(req.body.fromDate), toDate: dateOnly(req.body.toDate), reason: req.body.reason } });
  await audit(staff(req).userId, 'create', 'DoctorLeave', l.id, null, l);
  res.status(201).json({ ...l, fromDate: req.body.fromDate, toDate: req.body.toDate, affectedBookings: bookings });
});

doctorRouter.delete('/leaves/:id', async (req, res) => {
  const l = await prisma.doctorLeave.findUnique({ where: { id: idParam(req.params.id) } });
  if (!l || l.doctorId !== myDoctorId(req)) throw notFound();
  if (l.status !== 'PENDING') throw conflict('Only pending requests can be withdrawn');
  await prisma.doctorLeave.delete({ where: { id: l.id } });
  res.json({ ok: true });
});

// ---------- My payouts (own only) ----------

doctorRouter.get('/payouts', async (req, res) => {
  const doctorId = myDoctorId(req);
  const settlements = await prisma.doctorSettlement.findMany({ where: { doctorId }, orderBy: { periodTo: 'desc' } });
  const unsettled = await prisma.payment.findMany({
    where: { settlementId: null, status: 'PAID', appointment: { session: { doctorId } } },
    select: { doctorFee: true, paidAt: true },
  });
  const monthStart = todayStr().slice(0, 8) + '01';
  const thisMonth = await prisma.payment.findMany({
    where: { status: 'PAID', appointment: { session: { doctorId } }, paidAt: { gte: new Date(`${monthStart}T00:00:00+05:30`) } },
    select: { doctorFee: true },
  });
  res.json({
    pendingAmount: r2(unsettled.reduce((n, p) => n + num(p.doctorFee), 0)),
    pendingPatients: unsettled.length,
    thisMonthAmount: r2(thisMonth.reduce((n, p) => n + num(p.doctorFee), 0)),
    thisMonthPatients: thisMonth.length,
    settlements: settlements.map((s) => ({
      id: s.id, periodFrom: dateStr(s.periodFrom), periodTo: dateStr(s.periodTo), patientCount: s.patientCount,
      totalDoctorFee: num(s.totalDoctorFee), status: s.status, paidAt: s.paidAt, createdAt: s.createdAt,
    })),
  });
});
