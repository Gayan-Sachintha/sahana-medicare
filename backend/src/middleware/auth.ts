import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { config } from '../config.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export type StaffToken = { kind: 'staff'; userId: number; role: Role; doctorId?: number | null; name: string };
export type PatientToken = { kind: 'patient'; patientId: number; name: string };
export type AuthToken = StaffToken | PatientToken;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthToken;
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
      req.auth = jwt.verify(h.slice(7), config.jwtSecret) as AuthToken;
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
    req.auth = jwt.verify(h.slice(7), config.jwtSecret) as AuthToken;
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
export function requireStaff(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    requireAuth(req, res, (err?: unknown) => {
      if (err) return next(err);
      const a = req.auth;
      if (a?.kind !== 'staff') return next(forbidden());
      if (roles.length && a.role !== 'ADMIN' && !roles.includes(a.role)) return next(forbidden());
      next();
    });
  };
}

export const staff = (req: Request) => req.auth as StaffToken;
export const patient = (req: Request) => req.auth as PatientToken;
