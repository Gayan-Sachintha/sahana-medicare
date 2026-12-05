import i18n from '../i18n';
import { time12 } from '../lib/format';

const DAY = (n: number) => new Date(Date.UTC(2024, 0, 7 + n)).toLocaleDateString(i18n.language === 'si' ? 'si-LK' : i18n.language === 'ta' ? 'ta-LK' : 'en-GB', { weekday: 'short', timeZone: 'UTC' });

export const dayName = DAY;

/** "Mon, Wed, Fri · 4:00 PM - 8:00 PM" */
export function scheduleSummary(rows?: { dayOfWeek: number; startTime: string; endTime: string }[]) {
  if (!rows?.length) return '';
  const byTime = new Map<string, number[]>();
  for (const r of rows) {
    const k = `${time12(r.startTime)} - ${time12(r.endTime)}`;
    byTime.set(k, [...(byTime.get(k) ?? []), r.dayOfWeek]);
  }
  return [...byTime.entries()].map(([time, days]) => `${days.length === 7 ? 'Daily' : days.map(DAY).join(', ')} · ${time}`).join(' / ');
}
