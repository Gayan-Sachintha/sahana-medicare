import type { HospitalClosure } from '@prisma/client';
import { prisma } from '../db.js';
import { dateOnly, toMinutes } from '../lib/dates.js';

export type ClosureScope = 'channeling' | 'opd' | 'online';

export async function getClosure(date: string) {
  return prisma.hospitalClosure.findUnique({ where: { closureDate: dateOnly(date) } });
}

/**
 * Is the scope closed on this date (for a time range, when given)?
 * FULL_DAY closes the whole day. SPECIAL_HOURS keeps the hospital open only between openFrom and openTo.
 */
export function closureBlocks(c: HospitalClosure | null, scope: ClosureScope, start?: string, end?: string): boolean {
  if (!c) return false;
  const applies = scope === 'channeling' ? c.closesChanneling : scope === 'opd' ? c.closesOPD : c.closesOnlineBooking;
  if (!applies) return false;
  if (c.closureType === 'FULL_DAY') return true;
  if (!start || !c.openFrom || !c.openTo) return false;
  const s = toMinutes(start);
  const e = end ? toMinutes(end) : s;
  return s < toMinutes(c.openFrom) || e > toMinutes(c.openTo);
}

export async function isClosed(date: string, scope: ClosureScope, start?: string, end?: string) {
  return closureBlocks(await getClosure(date), scope, start, end);
}
