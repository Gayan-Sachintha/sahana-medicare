import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { body, zPassword, zPhone } from '../middleware/validate.js';
import { forgetStaff, requireAuth, signToken, staff } from '../middleware/auth.js';
import { badRequest, HttpError, unauthorized } from '../lib/errors.js';
import { normalizePhone } from '../lib/phone.js';
import { notify } from '../services/notify/index.js';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';

export const authRouter = Router();

// Only failed sign-ins count, per IP address + account, so many staff behind the hospital's one internet
// connection are not blocked, while password guessing on any account is.
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? '')}:${String(req.body?.email ?? req.body?.phone ?? '').toLowerCase().slice(0, 100)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many wrong attempts. Try again in 15 minutes.' },
});
// Second limit per account from ANY address: someone guessing one password from many machines is
// still stopped. Higher than the per-IP limit so a guesser cannot easily lock real staff out.
const accountLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: Number(process.env.LOGIN_ACCOUNT_LIMIT ?? 30),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `acct:${String(req.body?.email ?? req.body?.phone ?? '').toLowerCase().slice(0, 100)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many wrong attempts on this account. Try again in an hour or ask the admin.' },
});
// OTP_IP_LIMIT can be raised for automated tests (many test patients from one machine)
const otpLimiter = rateLimit({ windowMs: 10 * 60_000, limit: Number(process.env.OTP_IP_LIMIT ?? 5), standardHeaders: true, legacyHeaders: false, message: { error: 'Too many codes requested. Try again in 10 minutes.' } });

const hashCode = (phone: string, code: string) => crypto.createHash('sha256').update(`${phone}:${code}:${config.jwtSecret}`).digest('hex');

export function staffTokenFor(u: { id: number; role: string; fullName: string; doctor?: { id: number } | null }) {
  return signToken({ kind: 'staff', userId: u.id, role: u.role as never, doctorId: u.doctor?.id ?? null, name: u.fullName });
}

// ---- Staff (admin, reception, cashier, doctor): email + password ----
authRouter.post('/staff/login', loginLimiter, accountLimiter, body(z.object({ email: z.string().email(), password: z.string().min(1) })), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email.toLowerCase() }, include: { doctor: { select: { id: true } } } });
  if (!user || !user.isActive || !(await bcrypt.compare(req.body.password, user.passwordHash))) throw unauthorized('Wrong email or password');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.json({
    token: staffTokenFor(user),
    user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, doctorId: user.doctor?.id ?? null },
  });
});

authRouter.post('/staff/change-password', requireAuth, body(z.object({ currentPassword: z.string(), newPassword: zPassword })), async (req, res) => {
  const s = staff(req);
  if (s.kind !== 'staff') throw unauthorized();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) throw badRequest('Current password is wrong');
  // older tokens (other browsers, a stolen token) stop working; this browser gets a fresh token
  const changedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(req.body.newPassword, 10), passwordChangedAt: changedAt },
    include: { doctor: { select: { id: true } } },
  });
  forgetStaff(user.id);
  await audit(user.id, 'change_password', 'User', user.id);
  res.json({ ok: true, token: staffTokenFor(updated) });
});

// ---- Patients: phone number + SMS code ----
export async function sendOtp(phoneRaw: string, language: 'si' | 'en' | 'ta' = 'en') {
  const phone = normalizePhone(phoneRaw);
  // per phone number limit too, so nobody can flood one number with SMS from many IP addresses
  const recent = await prisma.otpCode.count({ where: { phone, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
  if (recent >= 4) throw new HttpError(429, 'Too many codes were sent to this number. Please try again in 15 minutes.');
  const code = String(crypto.randomInt(100000, 1000000));
  await prisma.otpCode.create({ data: { phone, codeHash: hashCode(phone, code), expiresAt: new Date(Date.now() + 5 * 60_000) } });
  const patient = await prisma.patient.findUnique({ where: { phone } });
  await notify({ type: 'OTP', patientId: patient?.id, phone, language: patient?.preferredLanguage ?? language, vars: { code }, smsOnly: true });
  return { phone, code, isNew: !patient };
}

export async function verifyOtp(phoneRaw: string, code: string) {
  const phone = normalizePhone(phoneRaw);
  const otp = await prisma.otpCode.findFirst({ where: { phone, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: 'desc' } });
  if (!otp) throw badRequest('The code has expired. Please ask for a new code.');
  if (otp.attempts >= 5) throw badRequest('Too many wrong codes. Please ask for a new code.');
  const given = Buffer.from(hashCode(phone, code.trim()));
  const stored = Buffer.from(otp.codeHash);
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    await prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw badRequest('Wrong code. Please check the SMS and try again.');
  }
  await prisma.otpCode.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
  return phone;
}

authRouter.post(
  '/patient/request-code',
  otpLimiter,
  body(z.object({ phone: zPhone, language: z.enum(['si', 'en', 'ta']).optional() })),
  async (req, res) => {
    const r = await sendOtp(req.body.phone, req.body.language);
    res.json({ sent: true, isNew: r.isNew, ...(config.otpDevEcho ? { devCode: r.code } : {}) });
  },
);

authRouter.post(
  '/patient/verify',
  loginLimiter,
  accountLimiter,
  body(
    z.object({
      phone: zPhone,
      code: z.string().min(4).max(8),
      fullName: z.string().min(2).max(100).optional(),
      email: z.string().email().optional().or(z.literal('')),
      preferredLanguage: z.enum(['si', 'en', 'ta']).optional(),
    }),
  ),
  async (req, res) => {
    const phone = normalizePhone(req.body.phone);
    let patient = await prisma.patient.findUnique({ where: { phone } });
    if (!patient && !req.body.fullName) throw badRequest('Please enter your name', { needName: true });
    await verifyOtp(phone, req.body.code);
    if (!patient) {
      patient = await prisma.patient.create({
        data: { phone, fullName: req.body.fullName!, email: req.body.email || null, preferredLanguage: req.body.preferredLanguage ?? 'en' },
      });
    }
    res.json({ token: signToken({ kind: 'patient', patientId: patient.id, name: patient.fullName }, '30d'), patient });
  },
);

authRouter.get('/me', requireAuth, async (req, res) => {
  const a = req.auth!;
  if (a.kind === 'patient') {
    const p = await prisma.patient.findUnique({ where: { id: a.patientId } });
    if (!p) throw unauthorized();
    return res.json({ kind: 'patient', patient: p });
  }
  const u = await prisma.user.findUnique({ where: { id: a.userId }, include: { doctor: { select: { id: true, title: true, fullName: true, photoUrl: true } } } });
  if (!u || !u.isActive) throw unauthorized();
  res.json({ kind: 'staff', user: { id: u.id, fullName: u.fullName, email: u.email, role: u.role, phone: u.phone, doctor: u.doctor } });
});
