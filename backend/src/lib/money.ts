import { Prisma } from '@prisma/client';

export type Dec = Prisma.Decimal | number | string;

export const num = (v: Dec | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/** Round to 2 decimals. */
export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Split a total amount into the doctor fee and the hospital fee using the doctor's share percent. */
export function splitFee(amount: Dec, doctorSharePercent: Dec) {
  const a = num(amount);
  const doctorFee = r2((a * num(doctorSharePercent)) / 100);
  return { amount: r2(a), doctorFee, hospitalFee: r2(a - doctorFee) };
}
