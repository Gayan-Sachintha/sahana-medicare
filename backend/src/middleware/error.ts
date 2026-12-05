import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { HttpError } from '../lib/errors.js';

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  // body-parser errors: broken JSON or a body that is too big
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body is not valid JSON' });
  if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large' });
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'This record already exists', details: { fields: err.meta?.target } });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
    if (err.code === 'P2003') return res.status(409).json({ error: 'This record is used by other records and cannot be changed or deleted' });
    if (err.code === 'P2034') return res.status(409).json({ error: 'Someone else changed this at the same time. Please try again.' });
    if (err.code.startsWith('P10')) return dbDown(req, res, err);
  }
  if (err instanceof Prisma.PrismaClientInitializationError || err instanceof Prisma.PrismaClientRustPanicError) return dbDown(req, res, err);
  if (err instanceof Prisma.PrismaClientValidationError) {
    console.error(`[${req.id}] Prisma validation error`, err.message);
    return res.status(400).json({ error: 'Some values are not valid', requestId: req.id });
  }
  console.error(`[${req.id}] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.', requestId: req.id });
}

function dbDown(req: Request, res: Response, err: unknown) {
  console.error(`[${req.id}] database unavailable`, err instanceof Error ? err.message : err);
  res.status(503).json({ error: 'The system is busy right now. Please try again in a minute.', requestId: req.id });
}
