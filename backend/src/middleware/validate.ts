import type { NextFunction, Request, Response } from 'express';
import { z, type ZodType } from 'zod';
import { badRequest } from '../lib/errors.js';

/** Parse req.body with a zod schema and replace it with the parsed value. */
export function body<T extends ZodType>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const r = schema.safeParse(req.body);
    if (!r.success) return next(badRequest('Please check the form', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))));
    req.body = r.data;
    next();
  };
}

/** Parse a query object. */
export function parseQuery<T extends ZodType>(schema: T, q: unknown): z.infer<T> {
  const r = schema.safeParse(q);
  if (!r.success) throw badRequest('Bad query', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

export const idParam = (v: string | string[] | undefined) => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  if (!Number.isInteger(n) || n <= 0) throw badRequest('Bad id');
  return n;
};

export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const zPhone = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+94|94|0)?7\d{8}$/, 'Enter a valid Sri Lankan mobile number'));

/** Staff password: 8-72 characters with at least one letter and one number (bcrypt uses the first 72 bytes). */
export const zPassword = z
  .string()
  .min(8, 'Password must have at least 8 characters')
  .max(72)
  .regex(/[A-Za-z]/, 'Password must have a letter')
  .regex(/\d/, 'Password must have a number');

/** Picture address: only http(s) links, so a "javascript:" or "data:" address can never reach a page. */
export const zPhotoUrl = z
  .string()
  .max(500)
  .url()
  .refine((s) => /^https?:\/\//i.test(s), 'Use an http or https link');
