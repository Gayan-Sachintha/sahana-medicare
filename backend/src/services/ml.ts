import { config } from '../config.js';
import { prisma } from '../db.js';

export type WaitFeatures = {
  patients_ahead: number;
  doctors_on_duty: number;
  hour: number;
  weekday: number;
  avg_consult_mins: number;
  priority: number; // 0 normal, 1 elderly/pregnant, 2 emergency
  is_holiday: number;
  arrivals_last_hour: number;
};

export type WaitPrediction = { minutes: number; source: 'ml' | 'fallback'; modelVersion?: string };

/** Simple formula used when the ML service is not running. */
export function fallbackWait(f: WaitFeatures) {
  return Math.max(0, Math.round((f.patients_ahead * f.avg_consult_mins) / Math.max(1, f.doctors_on_duty)));
}

let mlDownUntil = 0;

/** fetch() to the ML service, with its shared token. */
export function mlFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (config.mlToken) headers.set('x-ml-token', config.mlToken);
  return fetch(`${config.mlServiceUrl}${path}`, { ...init, headers });
}

/** Ask the ML service for wait times. Falls back to the formula if the service is down. */
export async function predictWaits(items: WaitFeatures[]): Promise<WaitPrediction[]> {
  if (!items.length) return [];
  if (Date.now() > mlDownUntil) {
    try {
      const res = await mlFetch('/predict', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items }),
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const body = (await res.json()) as { predictions: number[]; model_version?: string };
        return body.predictions.map((m) => ({ minutes: Math.max(0, Math.round(m)), source: 'ml', modelVersion: body.model_version }));
      }
    } catch {
      mlDownUntil = Date.now() + 30_000; // do not retry for 30 seconds
    }
  }
  return items.map((f) => ({ minutes: fallbackWait(f), source: 'fallback' }));
}

export async function mlHealth() {
  try {
    const res = await mlFetch('/health', { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { online: false };
    return { online: true, ...((await res.json()) as object) };
  } catch {
    return { online: false };
  }
}

/** Ask the ML service to retrain on the hospital's own queue history, then record the model. */
export async function retrainFromHistory(rows: unknown[]) {
  const res = await mlFetch('/train', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rows }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`ML service: ${await res.text()}`);
  const r = (await res.json()) as { model_name: string; version: string; algorithm: string; mae_minutes: number; metrics: object };
  await prisma.mlModel.updateMany({ data: { isActive: false } });
  return prisma.mlModel.create({
    data: { modelName: r.model_name, version: r.version, algorithm: r.algorithm, maeMinutes: r.mae_minutes, metrics: r.metrics, isActive: true },
  });
}

export async function activeModel() {
  return prisma.mlModel.findFirst({ where: { isActive: true }, orderBy: { trainedAt: 'desc' } });
}
