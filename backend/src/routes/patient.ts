import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { patient, requirePatient } from '../middleware/auth.js';
import { body, idParam, zDate, zTime } from '../middleware/validate.js';
import { appointmentInclude, bookChanneling, bookService, cancelAppointment, shapeAppointment } from '../services/booking.js';
import { dateOnly, dateStr, todayStr } from '../lib/dates.js';
import { liveSession, queueState } from '../services/queue.js';

export const patientRouter = Router();
patientRouter.use(requirePatient);

patientRouter.get('/me', async (req, res) => {
  res.json(await prisma.patient.findUniqueOrThrow({ where: { id: patient(req).patientId } }));
});

patientRouter.put(
  '/me',
  body(
    z.object({
      fullName: z.string().min(2).max(100).optional(),
      email: z.string().email().optional().or(z.literal('')),
      nic: z.string().regex(/^(\d{9}[vVxX]|\d{12})$/, 'Enter a valid NIC').optional().or(z.literal('')),
      dateOfBirth: zDate.optional().or(z.literal('')),
      gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
      preferredLanguage: z.enum(['si', 'en', 'ta']).optional(),
      bloodGroup: z.string().max(5).optional(),
      allergies: z.string().max(500).optional(),
      address: z.string().max(300).optional(),
    }),
  ),
  async (req, res) => {
    const b = req.body;
    const p = await prisma.patient.update({
      where: { id: patient(req).patientId },
      data: {
        ...b,
        email: b.email === '' ? null : b.email,
        nic: b.nic === '' ? null : b.nic,
        dateOfBirth: b.dateOfBirth ? dateOnly(b.dateOfBirth) : b.dateOfBirth === '' ? null : undefined,
      },
    });
    res.json(p);
  },
);

patientRouter.get('/appointments', async (req, res) => {
  const list = await prisma.appointment.findMany({
    where: { patientId: patient(req).patientId },
    include: appointmentInclude,
    orderBy: [{ bookingDate: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  const shaped = list.map(shapeAppointment);
  const today = todayStr();
  res.json({
    upcoming: shaped.filter((a) => a.date >= today && ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'].includes(a.status)).reverse(),
    past: shaped.filter((a) => !(a.date >= today && ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'].includes(a.status))),
  });
});

patientRouter.post(
  '/appointments',
  body(z.object({ sessionId: z.number().int(), appointmentNo: z.number().int().min(1).optional(), serviceId: z.number().int().optional(), channel: z.enum(['WEB', 'VOICE']).default('WEB'), notes: z.string().max(300).optional() })),
  async (req, res) => {
    const a = await bookChanneling({ patientId: patient(req).patientId, sessionId: req.body.sessionId, appointmentNo: req.body.appointmentNo, serviceId: req.body.serviceId, channel: req.body.channel, notes: req.body.notes });
    res.status(201).json(a);
  },
);

patientRouter.post(
  '/service-bookings',
  body(z.object({ serviceId: z.number().int(), date: zDate, timeSlot: zTime, channel: z.enum(['WEB', 'VOICE']).default('WEB') })),
  async (req, res) => {
    const a = await bookService({ patientId: patient(req).patientId, serviceId: req.body.serviceId, date: req.body.date, timeSlot: req.body.timeSlot, channel: req.body.channel });
    res.status(201).json(a);
  },
);

patientRouter.post('/appointments/:id/cancel', body(z.object({ reason: z.string().max(200).optional() })), async (req, res) => {
  res.json(await cancelAppointment(idParam(req.params.id), { byPatientId: patient(req).patientId, reason: req.body.reason ?? 'Cancelled by patient' }));
});

/** My OPD tokens today, with live position. */
patientRouter.get('/queue', async (req, res) => {
  const session = await liveSession();
  if (!session) return res.json({ open: false, entries: [] });
  const st = await queueState(session.id);
  const pid = patient(req).patientId;
  const mine = [
    ...st.waiting.filter((w) => w.patient.id === pid).map((w) => ({ token: w.token, status: 'WAITING', position: w.position, predictedWaitMins: w.predictedWaitMins })),
    ...st.nowServing.filter((w) => w.patient.id === pid).map((w) => ({ token: w.token, status: 'IN_CONSULTATION', position: 0, predictedWaitMins: 0 })),
  ];
  res.json({ open: true, entries: mine, nowServing: st.nowServing.map((n) => n.token), stats: st.stats });
});

patientRouter.get('/history', async (req, res) => {
  const list = await prisma.consultation.findMany({
    where: { patientId: patient(req).patientId },
    include: { items: true, doctor: { select: { title: true, fullName: true, specialty: { select: { nameEn: true, nameSi: true, nameTa: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(list.map((c) => ({ ...c, followUpDate: c.followUpDate ? dateStr(c.followUpDate) : null })));
});
