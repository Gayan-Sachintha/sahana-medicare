import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export type StaffToken = { kind: 'staff'; userId: number; role: Role; doctorId?: number | null; name: string };
export type PatientToken = { kind: 'patient'; patientId: number; name: string };
export type AuthToken = StaffToken | PatientToken;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthToken;
      id?: string;
    }
  }
}

export function signToken(payload: AuthToken, expiresIn: jwt.SignOptions['expiresIn'] = '12h') {
  return jwt.sign(payload, config.jwtSecret, { expiresIn });
}

/** Reads the token if present. Never rejects. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) {
    try {
      req.auth = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ['HS256'] }) as AuthToken;
    } catch {
      /* ignore bad token on optional routes */
    }
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return next(unauthorized());
  try {
    req.auth = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ['HS256'] }) as AuthToken;
    next();
  } catch {
    next(unauthorized('Your session has expired. Please sign in again.'));
  }
}

export function requirePatient(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, (err?: unknown) => {
    if (err) return next(err);
    if (req.auth?.kind !== 'patient') return next(forbidden());
    next();
  });
}

/** Staff only, optionally limited to some roles. ADMIN always passes. */
const staffCache = new Map<number, { at: number; active: boolean; role: Role; pwdAt: number }>();
async function staffStillValid(a: StaffToken & { iat?: number }) {
  let c = staffCache.get(a.userId);
  if (!c || Date.now() - c.at > 60_000) {
    const u = await prisma.user.findUnique({ where: { id: a.userId }, select: { isActive: true, role: true, passwordChangedAt: true } });
    c = { at: Date.now(), active: !!u?.isActive, role: (u?.role ?? a.role) as Role, pwdAt: u?.passwordChangedAt ? Math.floor(u.passwordChangedAt.getTime() / 1000) : 0 };
    staffCache.set(a.userId, c);
  }
  // tokens signed before the last password change are no longer accepted (a stolen token stops working)
  const issuedBeforePasswordChange = c.pwdAt > 0 && (a.iat ?? 0) < c.pwdAt;
  return c.active && c.role === a.role && !issuedBeforePasswordChange;
}

/** Call after changing a staff account so the change applies at once. */
export function forgetStaff(userId: number) {
  staffCache.delete(userId);
}

export function requireStaff(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    requireAuth(req, res, (err?: unknown) => {
      if (err) return next(err);
      const a = req.auth;
      if (a?.kind !== 'staff') return next(forbidden());
      if (roles.length && a.role !== 'ADMIN' && !roles.includes(a.role)) return next(forbidden());
      // a disabled account (or a changed role) stops working within a minute, even with an old token
      staffStillValid(a)
        .then((ok) => next(ok ? undefined : unauthorized('Your account was changed or disabled. Please sign in again.')))
        .catch(next);
    });
  };
}

export const staff = (req: Request) => req.auth as StaffToken;
export const patient = (req: Request) => req.auth as PatientToken;
