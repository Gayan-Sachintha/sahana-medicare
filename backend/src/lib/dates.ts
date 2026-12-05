import { config } from '../config.js';

/** "YYYY-MM-DD" for a moment, in the hospital time zone. */
export function ymd(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Current "HH:MM" in the hospital time zone. */
export function hm(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: config.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

/** A @db.Date value (UTC midnight) for "YYYY-MM-DD". */
export function dateOnly(s: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`Bad date: ${s}`);
  return new Date(`${s}T00:00:00.000Z`);
}

/** "YYYY-MM-DD" of a @db.Date value. */
export function dateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(s: string, n: number): string {
  const d = dateOnly(s);
  d.setUTCDate(d.getUTCDate() + n);
  return dateStr(d);
}

export function dayOfWeek(s: string): number {
  return dateOnly(s).getUTCDay();
}

export function todayStr(): string {
  return ymd(new Date());
}

export function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(n: number): string {
  const h = Math.floor(n / 60) % 24;
  const m = n % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** The hour (0-23) of a moment in the hospital time zone. */
export function localHour(d: Date): number {
  return Number(hm(d).slice(0, 2));
}

/** Weekday (0 = Sunday) of a moment in the hospital time zone. */
export function localWeekday(d: Date): number {
  return dayOfWeek(ymd(d));
}

/** Start of a local day as a UTC instant (for timestamp range filters). */
export function localDayStart(s: string): Date {
  // Asia/Colombo has no DST, so a fixed offset lookup per date is fine
  const probe = new Date(`${s}T12:00:00Z`);
  const local = new Date(probe.toLocaleString('en-US', { timeZone: config.tz }));
  const utc = new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMs = local.getTime() - utc.getTime();
  return new Date(dateOnly(s).getTime() - offsetMs);
}

export function localDayRange(from: string, to: string = from): { gte: Date; lt: Date } {
  return { gte: localDayStart(from), lt: localDayStart(addDays(to, 1)) };
}
