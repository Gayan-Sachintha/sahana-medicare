import { describe, expect, it } from 'vitest';
import { addDays, initials, lkr, time12 } from './format';
import { scheduleSummary } from '../components/schedule';

describe('format helpers', () => {
  it('time12 turns 24h into 12h', () => {
    expect(time12('00:05')).toBe('12:05 AM');
    expect(time12('09:00')).toBe('9:00 AM');
    expect(time12('12:00')).toBe('12:00 PM');
    expect(time12('16:30')).toBe('4:30 PM');
    expect(time12(null)).toBe('');
  });

  it('lkr formats rupees without decimals', () => {
    expect(lkr(3500)).toBe('LKR 3,500');
    expect(lkr('2500.40')).toBe('LKR 2,500');
    expect(lkr(null)).toBe('LKR 0');
  });

  it('addDays crosses months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('initials skip titles', () => {
    expect(initials('Dr. Kasun Silva')).toBe('KS');
    expect(initials('Nimali')).toBe('N');
  });

  it('scheduleSummary groups days with the same hours', () => {
    expect(
      scheduleSummary([
        { dayOfWeek: 1, startTime: '16:00', endTime: '19:00' },
        { dayOfWeek: 4, startTime: '16:00', endTime: '19:00' },
        { dayOfWeek: 6, startTime: '09:00', endTime: '12:00' },
      ]),
    ).toBe('Mon, Thu · 4:00 PM - 7:00 PM / Sat · 9:00 AM - 12:00 PM');
    expect(scheduleSummary([])).toBe('');
  });
});
