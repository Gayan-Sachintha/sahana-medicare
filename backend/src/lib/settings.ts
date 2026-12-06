import { badRequest } from './errors.js';
import { prisma } from '../db.js';

export const DEFAULT_SETTINGS = {
  hospitalName: 'Sahana Hospital',
  hospitalPhone: '011 2 345 678',
  hospitalEmail: 'info@sahanahospital.lk',
  hospitalAddress: 'Sahana Hospital, Sri Lanka',
  serviceOpenFrom: '07:00',
  serviceOpenTo: '17:00',
  bookingDaysAhead: 30,
  cancelCutoffHours: 2,
  reminderHoursBefore: 3,
  opdAvgConsultMins: 6,
  queueAlertAhead: 3,
  smsEnabled: true,
  emailEnabled: true,
  opdFee: 800,
  opdDoctorSharePercent: 0,
  chatbotCanBook: true,
  voiceBookingEnabled: true,
  emergencyReply: true,
  chatHandover: true,
};

export type Settings = typeof DEFAULT_SETTINGS;

// Settings are read on almost every request, so keep them in memory for a short time.
let cache: { at: number; value: Settings } | null = null;
const TTL_MS = 30_000;

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const rows = await prisma.setting.findMany();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  cache = { at: Date.now(), value: out as Settings };
  return cache.value;
}

/** Saves known keys only, and only when the value has the same type as the default (string, number or boolean). */
export async function setSettings(values: Partial<Settings>) {
  const bad: string[] = [];
  const ok: [string, unknown][] = [];
  for (const [key, value] of Object.entries(values)) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    const def = DEFAULT_SETTINGS[key as keyof Settings];
    if (typeof value !== typeof def || (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) || (typeof value === 'string' && value.length > 300)) {
      bad.push(key);
      continue;
    }
    ok.push([key, value]);
  }
  if (bad.length) throw badRequest(`Invalid value for: ${bad.join(', ')}`);
  await prisma.$transaction(ok.map(([key, value]) => prisma.setting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } })));
  cache = null;
}
