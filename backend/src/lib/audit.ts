import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

type Tx = Prisma.TransactionClient | typeof prisma;

function clean(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  const json = JSON.parse(JSON.stringify(v, (k, val) => (k === 'passwordHash' || k === 'codeHash' ? undefined : val)));
  return json;
}

/** Write one row to AUDIT_LOG with the old and new values. */
export async function audit(
  userId: number | null | undefined,
  action: string,
  tableName: string,
  recordId: string | number,
  oldValue?: unknown,
  newValue?: unknown,
  tx: Tx = prisma,
) {
  await tx.auditLog.create({
    data: {
      userId: userId ?? null,
      action,
      tableName,
      recordId: String(recordId),
      oldValue: clean(oldValue),
      newValue: clean(newValue),
    },
  });
}
