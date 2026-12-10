import { clearCache } from '../lib/cache.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { requireStaff, staff } from '../middleware/auth.js';
import { body, idParam, parseQuery, zDate, zPhone, zTime } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import {
  appointmentDetails, appointmentInclude, bookChanneling, bookService, cancelAppointment, findOrCreatePatient, shapeAppointment,
} from '../services/booking.js';
import { dateOnly, dateStr, todayStr } from '../lib/dates.js';
import { audit } from '../lib/audit.js';
import { ensureUpcomingSessions } from '../services/sessions.js';
import { addToQueue, callNext, getOrOpenSession, queueState, setEntryStatus, startConsult, tokenLabel } from '../services/queue.js';
import { retryNotification } from '../services/notify/index.js';
import { maskPhone, normalizePhone } from '../lib/phone.js';

export const staffRouter = Router();

// Everyone on staff can look things up. Money and medical data are limited further down.
staffRouter.use(requireStaff('RECEPTIONIST', 'CASHIER', 'DOCTOR'));
// bookings and session changes made by staff change the free numbers patients see
staffRouter.use((req, _res, next) => {
  if (req.method !== 'GET') clearCache('doctors:');
  next();
});

const patientInput = z.object({
  fullName: z.string().min(2).max(100),
  phone: zPhone,
  email: z.string().email().optional().or(z.literal('')),
  nic: z.string().optional().or(z.literal('')),
  preferredLanguage: z.enum(['si', 'en', 'ta']).default('en'),
});

// ---------- Appointments ----------

staffRouter.get('/appointments', async (req, res) => {
  const q = parseQuery(
    z.object({
      date: zDate.optional(), from: zDate.optional(), to: zDate.optional(), doctorId: z.coerce.number().int().optional(),
      status: z.string().optional(), channel: z.string().optional(), q: z.string().optional(), serviceOnly: z.coerce.boolean().optional(),
      page: z.coerce.number().int().min(1).default(1),
    }),
    req.query,
  );
  const s = staff(req);
  const from = q.date ?? q.from ?? todayStr();
  const to = q.date ?? q.to ?? from;
  const where: Prisma.AppointmentWhereInput = {
    bookingDate: { gte: dateOnly(from), lte: dateOnly(to) },
    ...(q.doctorId ? { session: { doctorId: q.doctorId } } : {}),
    ...(s.role === 'DOCTOR' ? { session: { doctorId: s.doctorId ?? -1 } } : {}),
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.channel ? { bookingChannel: q.channel as never } : {}),
    ...(q.serviceOnly ? { sessionId: null } : {}),
    ...(q.q
      ? {
          OR: [
            { referenceNo: { contains: q.q, mode: 'insensitive' } },
            { patient: { fullName: { contains: q.q, mode: 'insensitive' } } },
            { patient: { phone: { contains: normalizePhone(q.q) } } },
          ],
        }
      : {}),
  };
  const [total, list] = await Promise.all([
    prisma.appointment.count({ where }),
    prisma.appointment.findMany({
      where, include: appointmentInclude, orderBy: [{ bookingDate: 'asc' }, { sessionId: 'asc' }, { appointmentNo: 'asc' }],
      skip: (q.page - 1) * 50, take: 50,
    }),
  ]);
  res.json({ total, page: q.page, items: list.map(shapeAppointment) });
});

staffRouter.get('/appointments/:id', async (req, res) => {
  res.json(await appointmentDetails(idParam(req.params.id)));
});

/** Phone call or walk-in booking entered by staff. */
staffRouter.post(
  '/appointments',
  requireStaff('RECEPTIONIST', 'CASHIER'),
  body(
    z.object({
      patientId: z.number().int().optional(),
      patient: patientInput.optional(),
      sessionId: z.number().int().optional(),
      appointmentNo: z.number().int().min(1).optional(),
      serviceId: z.number().int().optional(),
      date: zDate.optional(),
      timeSlot: zTime.optional(),
      channel: z.enum(['PHONE', 'WALK_IN']).default('PHONE'),
      notes: z.string().max(300).optional(),
    }),
  ),
  async (req, res) => {
    const b = req.body;
    const s = staff(req);
    let patientId = b.patientId;
    if (!patientId) {
      if (!b.patient) throw badRequest('Choose a patient or enter patient details');
      patientId = (await findOrCreatePatient(b.patient)).id;
    }
    let appt;
    if (b.sessionId) appt = await bookChanneling({ patientId, sessionId: b.sessionId, appointmentNo: b.appointmentNo, serviceId: b.serviceId, channel: b.channel, bookedByUserId: s.userId, notes: b.notes });
    else if (b.serviceId && b.date && b.timeSlot) appt = await bookService({ patientId, serviceId: b.serviceId, date: b.date, timeSlot: b.timeSlot, channel: b.channel, bookedByUserId: s.userId, notes: b.notes });
    else throw badRequest('Choose a doctor session, or a service with date and time');
    res.status(201).json(appt);
  },
);

staffRouter.post('/appointments/:id/check-in', requireStaff('RECEPTIONIST', 'CASHIER'), async (req, res) => {
  const id = idParam(req.params.id);
  const a = await prisma.appointment.findUnique({ where: { id } });
  if (!a) throw notFound();
  if (a.status !== 'BOOKED') throw conflict(`This booking is ${a.status.toLowerCase().replace('_', ' ')}`);
  if (dateStr(a.bookingDate) !== todayStr()) throw conflict('Only today\'s bookings can be checked in');
  const upd = await prisma.appointment.update({ where: { id }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } });
  await audit(staff(req).userId, 'check_in', 'Appointment', id, { status: a.status }, { status: upd.status });
  res.json(await appointmentDetails(id));
});

staffRouter.post('/appointments/:id/cancel', requireStaff('RECEPTIONIST'), body(z.object({ reason: z.string().min(2).max(200) })), async (req, res) => {
  res.json(await cancelAppointment(idParam(req.params.id), { byUserId: staff(req).userId, reason: req.body.reason }));
});

staffRouter.patch('/appointments/:id/status', requireStaff('RECEPTIONIST', 'DOCTOR'), body(z.object({ status: z.enum(['NO_SHOW', 'COMPLETED', 'IN_CONSULTATION', 'CHECKED_IN']) })), async (req, res) => {
  const id = idParam(req.params.id);
  const s = staff(req);
  const a = await prisma.appointment.findUnique({ where: { id }, include: { session: true } });
  if (!a) throw notFound();
  if (s.role === 'DOCTOR' && a.session?.doctorId !== s.doctorId) throw forbidden();
  const upd = await prisma.appointment.update({ where: { id }, data: { status: req.body.status } });
  await audit(s.userId, 'status', 'Appointment', id, { status: a.status }, { status: upd.status });
  res.json(await appointmentDetails(id));
});

// ---------- Channel sessions ----------

staffRouter.get('/sessions', async (req, res) => {
  const q = parseQuery(z.object({ date: zDate.optional(), doctorId: z.coerce.number().int().optional() }), req.query);
  await ensureUpcomingSessions();
  const s = staff(req);
  const date = q.date ?? todayStr();
  const list = await prisma.channelSession.findMany({
    where: {
      sessionDate: dateOnly(date),
      ...(q.doctorId ? { doctorId: q.doctorId } : {}),
      ...(s.role === 'DOCTOR' ? { doctorId: s.doctorId ?? -1 } : {}),
    },
    include: {
      doctor: { select: { id: true, title: true, fullName: true, specialty: { select: { nameEn: true } } } },
      appointments: { select: { status: true } },
    },
    orderBy: { startTime: 'asc' },
  });
  res.json(
    list.map(({ appointments, ...x }) => ({
      ...x,
      sessionDate: dateStr(x.sessionDate),
      counts: {
        booked: appointments.filter((a) => a.status !== 'CANCELLED').length,
        checkedIn: appointments.filter((a) => a.status === 'CHECKED_IN').length,
        completed: appointments.filter((a) => a.status === 'COMPLETED').length,
        cancelled: appointments.filter((a) => a.status === 'CANCELLED').length,
      },
    })),
  );
});

staffRouter.patch(
  '/sessions/:id',
  requireStaff('RECEPTIONIST', 'DOCTOR'),
  body(z.object({ currentNo: z.number().int().min(0).optional(), status: z.enum(['SCHEDULED', 'ONGOING', 'COMPLETED']).optional() })),
  async (req, res) => {
    const id = idParam(req.params.id);
    const s = staff(req);
    const old = await prisma.channelSession.findUnique({ where: { id } });
    if (!old) throw notFound();
    if (s.role === 'DOCTOR' && old.doctorId !== s.doctorId) throw forbidden();
    const upd = await prisma.channelSession.update({ where: { id }, data: req.body });
    await audit(s.userId, 'update', 'ChannelSession', id, { currentNo: old.currentNo, status: old.status }, req.body);
    res.json({ ...upd, sessionDate: dateStr(upd.sessionDate) });
  },
);

// ---------- Patients ----------

staffRouter.get('/patients', async (req, res) => {
  const q = parseQuery(z.object({ q: z.string().optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
  const where: Prisma.PatientWhereInput = q.q
    ? {
        OR: [
          { fullName: { contains: q.q, mode: 'insensitive' } },
          { phone: { contains: normalizePhone(q.q) } },
          { nic: { contains: q.q, mode: 'insensitive' } },
        ],
      }
    : {};
  const [total, items] = await Promise.all([
    prisma.patient.count({ where }),
    prisma.patient.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * 30, take: 30,
      include: { _count: { select: { appointments: true, queueEntries: true } }, appointments: { orderBy: { bookingDate: 'desc' }, take: 1, select: { bookingDate: true } } },
    }),
  ]);
  res.json({
    total,
    items: items.map(({ passwordHash: _p, appointments, ...p }) => ({ ...p, lastVisit: appointments[0] ? dateStr(appointments[0].bookingDate) : null })),
  });
});

staffRouter.post('/patients', requireStaff('RECEPTIONIST', 'CASHIER'), body(patientInput), async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (await prisma.patient.findUnique({ where: { phone } })) throw conflict('A patient with this phone number already exists');
  const p = await findOrCreatePatient(req.body);
  await audit(staff(req).userId, 'create', 'Patient', p.id, null, p);
  res.status(201).json(p);
});

staffRouter.put(
  '/patients/:id',
  requireStaff('RECEPTIONIST'),
  body(patientInput.partial().extend({ bloodGroup: z.string().max(5).optional(), allergies: z.string().max(500).optional() })),
  async (req, res) => {
    const id = idParam(req.params.id);
    const old = await prisma.patient.findUnique({ where: { id } });
    if (!old) throw notFound();
    const data = { ...req.body, ...(req.body.phone ? { phone: normalizePhone(req.body.phone) } : {}), email: req.body.email === '' ? null : req.body.email, nic: req.body.nic === '' ? null : req.body.nic };
    const p = await prisma.patient.update({ where: { id }, data });
    await audit(staff(req).userId, 'update', 'Patient', id, old, p);
    res.json(p);
  },
);

staffRouter.get('/patients/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const s = staff(req);
  const p = await prisma.patient.findUnique({ where: { id } });
  if (!p) throw notFound();
  const appts = await prisma.appointment.findMany({ where: { patientId: id }, include: appointmentInclude, orderBy: { bookingDate: 'desc' }, take: 50 });
  // medical history only for admins and for a doctor who has seen or will see this patient
  let medical = s.role === 'ADMIN';
  if (s.role === 'DOCTOR' && s.doctorId) {
    const [linked, linkedOpd] = await Promise.all([
      prisma.appointment.count({ where: { patientId: id, session: { doctorId: s.doctorId } } }),
      prisma.opdQueueEntry.count({ where: { patientId: id, opdSession: { doctorId: s.doctorId } } }),
    ]);
    medical = linked + linkedOpd > 0;
  }
  const consultations = medical
    ? await prisma.consultation.findMany({
        where: { patientId: id },
        include: { items: true, doctor: { select: { title: true, fullName: true, specialty: { select: { nameEn: true } } } } },
        orderBy: { createdAt: 'desc' },
      })
    : [];
  const { passwordHash: _p, ...patient } = p;
  res.json({
    patient: { ...patient, dateOfBirth: p.dateOfBirth ? dateStr(p.dateOfBirth) : null, ...(medical ? {} : { allergies: undefined, bloodGroup: undefined }) },
    appointments: appts.map(shapeAppointment),
    consultations: consultations.map((c) => ({ ...c, followUpDate: c.followUpDate ? dateStr(c.followUpDate) : null })),
  });
});

// ---------- OPD queue ----------

staffRouter.get('/opd/sessions', async (req, res) => {
  const q = parseQuery(z.object({ date: zDate.optional() }), req.query);
  const list = await prisma.opdSession.findMany({
    where: { sessionDate: dateOnly(q.date ?? todayStr()) },
    include: { doctor: { select: { id: true, title: true, fullName: true } }, _count: { select: { entries: true } } },
    orderBy: { id: 'asc' },
  });
  res.json(list.map((x) => ({ ...x, sessionDate: dateStr(x.sessionDate) })));
});

staffRouter.post(
  '/opd/sessions',
  requireStaff('RECEPTIONIST'),
  body(z.object({ date: zDate.optional(), shift: z.enum(['MORNING', 'EVENING', 'NIGHT']).optional(), department: z.string().max(60).optional(), roomNo: z.string().optional(), doctorsOnDuty: z.number().int().min(1).max(20).optional(), doctorId: z.number().int().optional() })),
  async (req, res) => {
    const s = await getOrOpenSession(req.body.date, req.body.shift, req.body);
    res.status(201).json(s);
  },
);

staffRouter.patch(
  '/opd/sessions/:id',
  requireStaff('RECEPTIONIST', 'DOCTOR'),
  body(z.object({ status: z.enum(['OPEN', 'CLOSED']).optional(), doctorsOnDuty: z.number().int().min(1).max(20).optional(), roomNo: z.string().optional(), doctorId: z.number().int().nullable().optional() })),
  async (req, res) => {
    const id = idParam(req.params.id);
    const upd = await prisma.opdSession.update({ where: { id }, data: req.body });
    await audit(staff(req).userId, 'update', 'OpdSession', id, null, req.body);
    res.json(upd);
  },
);

staffRouter.get('/opd/sessions/:id/state', async (req, res) => {
  const st = await queueState(idParam(req.params.id));
  const s = staff(req);
  // cashier sees tokens only
  if (s.role === 'CASHIER') {
    st.waiting.forEach((w) => (w.patient = { ...w.patient, phone: maskPhone(w.patient.phone) }));
  }
  res.json(st);
});

staffRouter.post(
  '/opd/sessions/:id/entries',
  requireStaff('RECEPTIONIST'),
  body(z.object({ patientId: z.number().int().optional(), patient: patientInput.optional(), priority: z.enum(['NORMAL', 'ELDERLY', 'PREGNANT', 'EMERGENCY']).default('NORMAL') })),
  async (req, res) => {
    let pid = req.body.patientId;
    if (!pid) {
      if (!req.body.patient) throw badRequest('Choose a patient or enter patient details');
      pid = (await findOrCreatePatient(req.body.patient)).id;
    }
    const r = await addToQueue(pid, req.body.priority, idParam(req.params.id));
    await audit(staff(req).userId, 'create', 'OpdQueueEntry', r.entry.id, null, { token: r.token });
    res.status(201).json(r);
  },
);

staffRouter.post('/opd/sessions/:id/call-next', requireStaff('RECEPTIONIST', 'DOCTOR'), async (req, res) => {
  res.json(await callNext(idParam(req.params.id)));
});

staffRouter.patch(
  '/opd/entries/:id',
  requireStaff('RECEPTIONIST', 'DOCTOR'),
  body(z.object({ status: z.enum(['IN_CONSULTATION', 'COMPLETED', 'SKIPPED', 'LEFT', 'WAITING']) })),
  async (req, res) => {
    const id = idParam(req.params.id);
    const e = req.body.status === 'IN_CONSULTATION' ? await startConsult(id) : await setEntryStatus(id, req.body.status);
    await audit(staff(req).userId, 'status', 'OpdQueueEntry', id, null, { status: req.body.status });
    const s = await prisma.opdSession.findUniqueOrThrow({ where: { id: e.opdSessionId } });
    res.json({ ...e, token: tokenLabel(s.tokenPrefix, e.tokenNo) });
  },
);

// ---------- Notifications (reception and admin) ----------

staffRouter.get('/notifications', requireStaff('RECEPTIONIST'), async (req, res) => {
  const q = parseQuery(z.object({ status: z.string().optional(), type: z.string().optional(), channel: z.string().optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
  const where: Prisma.NotificationWhereInput = {
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.type ? { type: q.type as never } : { type: { not: 'OTP' } }),
    ...(q.channel ? { channel: q.channel as never } : {}),
  };
  const [total, items, counts] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({ where, orderBy: { id: 'desc' }, skip: (q.page - 1) * 50, take: 50, include: { patient: { select: { fullName: true } } } }),
    prisma.notification.groupBy({ by: ['status'], where: { type: { not: 'OTP' }, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } }, _count: { _all: true } }),
  ]);
  res.json({ total, items, last24h: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) });
});

staffRouter.post('/notifications/:id/retry', requireStaff('RECEPTIONIST'), async (req, res) => {
  res.json(await retryNotification(idParam(req.params.id)));
});

// ---------- Global search (top bar) ----------

staffRouter.get('/search', async (req, res) => {
  const q = parseQuery(z.object({ q: z.string().min(2) }), req.query).q;
  const [patients, doctors, appts] = await Promise.all([
    prisma.patient.findMany({ where: { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { phone: { contains: normalizePhone(q) } }, { nic: { contains: q, mode: 'insensitive' } }] }, take: 5, select: { id: true, fullName: true, phone: true } }),
    prisma.doctor.findMany({ where: { fullName: { contains: q, mode: 'insensitive' } }, take: 5, select: { id: true, title: true, fullName: true } }),
    prisma.appointment.findMany({ where: { referenceNo: { contains: q, mode: 'insensitive' } }, take: 5, select: { id: true, referenceNo: true, bookingDate: true } }),
  ]);
  res.json({ patients, doctors, appointments: appts.map((a) => ({ ...a, bookingDate: dateStr(a.bookingDate) })) });
});

// list of doctors for dropdowns (staff)
staffRouter.get('/doctors', async (_req, res) => {
  const list = await prisma.doctor.findMany({ where: { isActive: true }, include: { specialty: { select: { nameEn: true } } }, orderBy: { fullName: 'asc' } });
  res.json(list.map((d) => ({ id: d.id, title: d.title, fullName: d.fullName, specialty: d.specialty.nameEn })));
});
