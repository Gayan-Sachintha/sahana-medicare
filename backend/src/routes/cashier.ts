import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireStaff, staff } from '../middleware/auth.js';
import { body, idParam, parseQuery, zDate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { appointmentInclude, shapeAppointment } from '../services/booking.js';
import { dateOnly, localDayRange, todayStr } from '../lib/dates.js';
import { splitFee, r2, num } from '../lib/money.js';
import { audit } from '../lib/audit.js';
import { normalizePhone } from '../lib/phone.js';
import { getSettings } from '../lib/settings.js';
import { tokenLabel } from '../services/queue.js';

export const cashierRouter = Router();
cashierRouter.use(requireStaff('CASHIER'));

export const receiptFor = (id: number, at = new Date()) => `RC-${String(at.getFullYear()).slice(2)}-${String(id).padStart(6, '0')}`;

export const paymentInclude = {
  appointment: { include: appointmentInclude },
  queueEntry: { include: { patient: { select: { id: true, fullName: true, phone: true } }, opdSession: true } },
  collectedBy: { select: { id: true, fullName: true } },
  refundApprovedBy: { select: { id: true, fullName: true } },
  refundRequestedBy: { select: { id: true, fullName: true } },
} as const;

type PaymentFull = NonNullable<Awaited<ReturnType<typeof loadPayment>>>;
async function loadPayment(id: number) {
  return prisma.payment.findUnique({ where: { id }, include: paymentInclude });
}

/** Shape for the screens. `withSplit` adds the doctor/hospital split (admin only). */
export function shapePayment(p: PaymentFull, withSplit = false) {
  const a = p.appointment ? shapeAppointment(p.appointment) : null;
  const patientName = a?.patient.fullName ?? p.queueEntry?.patient.fullName ?? '';
  const forText = a
    ? a.doctor
      ? `${a.doctor.title} ${a.doctor.fullName} · No. ${String(a.appointmentNo).padStart(2, '0')}`
      : `${a.service?.name ?? 'Service'} · ${a.time ?? ''}`
    : p.queueEntry
      ? `OPD · ${tokenLabel(p.queueEntry.opdSession.tokenPrefix, p.queueEntry.tokenNo)}`
      : '';
  return {
    id: p.id, receiptNo: p.receiptNo, amount: num(p.amount), method: p.method, status: p.status, paidAt: p.paidAt, refundedAt: p.refundedAt,
    refundReason: p.refundReason, patientName, forText, referenceNo: a?.referenceNo ?? null, appointmentId: p.appointmentId,
    collectedBy: p.collectedBy, refundRequestedBy: p.refundRequestedBy, refundApprovedBy: p.refundApprovedBy,
    doctor: a?.doctor ? { id: a.doctor.id, name: `${a.doctor.title} ${a.doctor.fullName}` } : null,
    ...(withSplit ? { doctorFee: num(p.doctorFee), hospitalFee: num(p.hospitalFee), settlementId: p.settlementId } : {}),
  };
}

/** Find unpaid bookings by reference no, phone or NIC. */
cashierRouter.get('/lookup', async (req, res) => {
  const q = parseQuery(z.object({ q: z.string().min(2) }), req.query).q.trim();
  const phone = normalizePhone(q);
  const list = await prisma.appointment.findMany({
    where: {
      status: { in: ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'] },
      bookingDate: { gte: dateOnly(todayStr()) },
      OR: [
        { referenceNo: { equals: q.toUpperCase() } },
        { patient: { phone } },
        { patient: { nic: { equals: q, mode: 'insensitive' } } },
      ],
    },
    include: appointmentInclude,
    orderBy: [{ bookingDate: 'asc' }, { appointmentNo: 'asc' }],
    take: 10,
  });
  res.json(list.map(shapeAppointment));
});

/** Take a payment. Amount and split come from the booking, never from the cashier. */
cashierRouter.post(
  '/payments',
  body(z.object({ appointmentId: z.number().int().optional(), queueEntryId: z.number().int().optional(), method: z.enum(['CASH', 'CARD']) })),
  async (req, res) => {
    const s = staff(req);
    const { appointmentId, queueEntryId, method } = req.body;
    if (!appointmentId === !queueEntryId) throw badRequest('Choose one booking or one OPD token');
    const payment = await prisma.$transaction(async (tx) => {
      let amount = 0;
      let share = 0;
      if (appointmentId) {
        await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`;
        const a = await tx.appointment.findUnique({ where: { id: appointmentId }, include: { payments: true } });
        if (!a) throw notFound('Booking not found');
        if (a.status === 'CANCELLED') throw conflict('This booking is cancelled');
        if (a.payments.some((p) => p.status !== 'REFUNDED')) throw conflict('This booking is already paid');
        amount = num(a.price);
        share = num(a.doctorSharePercent);
      } else {
        await tx.$queryRaw`SELECT id FROM "OpdQueueEntry" WHERE id = ${queueEntryId} FOR UPDATE`;
        const e = await tx.opdQueueEntry.findUnique({ where: { id: queueEntryId }, include: { payments: true } });
        if (!e) throw notFound('Token not found');
        if (e.payments.some((p) => p.status !== 'REFUNDED')) throw conflict('This token is already paid');
        const settings = await getSettings();
        amount = Number(settings.opdFee);
        share = Number(settings.opdDoctorSharePercent);
      }
      const split = splitFee(amount, share);
      const created = await tx.payment.create({
        data: {
          receiptNo: `TMP-${Date.now()}-${Math.random()}`, appointmentId, queueEntryId, collectedByUserId: s.userId,
          amount: split.amount, doctorFee: split.doctorFee, hospitalFee: split.hospitalFee, method,
        },
      });
      const p = await tx.payment.update({ where: { id: created.id }, data: { receiptNo: receiptFor(created.id) } });
      await audit(s.userId, 'create', 'Payment', p.id, null, p, tx);
      return p;
    });
    res.status(201).json(shapePayment((await loadPayment(payment.id))!));
  },
);

cashierRouter.get('/payments/:id', async (req, res) => {
  const p = await loadPayment(idParam(req.params.id));
  if (!p) throw notFound();
  const s = staff(req);
  if (s.role === 'CASHIER' && p.collectedByUserId !== s.userId) throw forbidden();
  res.json(shapePayment(p, s.role === 'ADMIN'));
});

/** The cashier's own collections. */
cashierRouter.get('/my-day', async (req, res) => {
  const q = parseQuery(z.object({ date: zDate.optional() }), req.query);
  const s = staff(req);
  const date = q.date ?? todayStr();
  const list = await prisma.payment.findMany({
    where: { collectedByUserId: s.userId, paidAt: localDayRange(date) },
    include: paymentInclude,
    orderBy: { id: 'desc' },
  });
  const paid = list.filter((p) => p.status !== 'REFUNDED');
  const close = await prisma.cashierDayClose.findUnique({ where: { userId_closeDate: { userId: s.userId, closeDate: dateOnly(date) } } });
  res.json({
    date,
    total: r2(paid.reduce((n, p) => n + num(p.amount), 0)),
    cash: r2(paid.filter((p) => p.method === 'CASH').reduce((n, p) => n + num(p.amount), 0)),
    card: r2(paid.filter((p) => p.method === 'CARD').reduce((n, p) => n + num(p.amount), 0)),
    count: paid.length,
    receipts: list.map((p) => shapePayment(p)),
    dayClose: close ? { cashCounted: num(close.cashCounted), systemCash: num(close.systemCash), difference: num(close.difference), createdAt: close.createdAt } : null,
  });
});

cashierRouter.post('/payments/:id/refund-request', body(z.object({ reason: z.string().min(3).max(200) })), async (req, res) => {
  const s = staff(req);
  const id = idParam(req.params.id);
  const p = await prisma.payment.findUnique({ where: { id } });
  if (!p) throw notFound();
  if (s.role === 'CASHIER' && p.collectedByUserId !== s.userId) throw forbidden();
  if (p.status !== 'PAID') throw conflict('Refund already requested or done');
  if (p.settlementId) throw conflict('This payment is already paid out to the doctor. Ask the admin.');
  const upd = await prisma.payment.update({ where: { id }, data: { status: 'REFUND_REQUESTED', refundReason: req.body.reason, refundRequestedByUserId: s.userId } });
  await audit(s.userId, 'refund_request', 'Payment', id, { status: p.status }, { status: upd.status, reason: req.body.reason });
  res.json(shapePayment((await loadPayment(id))!));
});

/** "Close my day": the cashier enters cash counted; the admin sees the difference. */
cashierRouter.post('/close-day', body(z.object({ cashCounted: z.number().min(0), note: z.string().max(300).optional() })), async (req, res) => {
  const s = staff(req);
  const date = todayStr();
  const paid = await prisma.payment.findMany({ where: { collectedByUserId: s.userId, paidAt: localDayRange(date), method: 'CASH', status: { not: 'REFUNDED' } } });
  const systemCash = r2(paid.reduce((n, p) => n + num(p.amount), 0));
  const existing = await prisma.cashierDayClose.findUnique({ where: { userId_closeDate: { userId: s.userId, closeDate: dateOnly(date) } } });
  if (existing) throw conflict('You already closed today. Ask the admin to change it.');
  const row = await prisma.cashierDayClose.create({
    data: { userId: s.userId, closeDate: dateOnly(date), cashCounted: req.body.cashCounted, systemCash, difference: r2(req.body.cashCounted - systemCash), note: req.body.note },
  });
  await audit(s.userId, 'close_day', 'CashierDayClose', row.id, null, row);
  res.status(201).json({ cashCounted: num(row.cashCounted), systemCash, difference: num(row.difference) });
});

/** OPD tokens waiting for payment today. */
cashierRouter.get('/opd-unpaid', async (_req, res) => {
  const entries = await prisma.opdQueueEntry.findMany({
    where: { opdSession: { sessionDate: dateOnly(todayStr()) }, payments: { none: { status: { not: 'REFUNDED' } } }, status: { not: 'LEFT' } },
    include: { patient: { select: { fullName: true, phone: true } }, opdSession: true },
    orderBy: { id: 'asc' },
  });
  const s = await getSettings();
  res.json(entries.map((e) => ({ id: e.id, token: tokenLabel(e.opdSession.tokenPrefix, e.tokenNo), patient: e.patient, status: e.status, amount: Number(s.opdFee) })));
});
