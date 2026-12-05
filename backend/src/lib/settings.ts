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

export async function getSettings(): Promise<Settings> {
  const rows = await prisma.setting.findMany();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out as Settings;
}

export async function setSettings(values: Partial<Settings>) {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    await prisma.setting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
  }
}
