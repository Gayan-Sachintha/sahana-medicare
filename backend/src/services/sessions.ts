import { prisma } from '../db.js';
import { addDays, dateOnly, dateStr, dayOfWeek, fromMinutes, hm, todayStr, toMinutes } from '../lib/dates.js';
import { closureBlocks } from './closures.js';
import { getSettings } from '../lib/settings.js';

/**
 * Create CHANNEL_SESSION rows from the weekly DOCTOR_SCHEDULE for every date in [from, to].
 * Skips closed dates and approved doctor leave. Existing sessions are left as they are.
 */
export async function ensureSessions(from: string, to: string, doctorId?: number) {
  const schedules = await prisma.doctorSchedule.findMany({
    where: { isActive: true, doctor: { isActive: true }, ...(doctorId ? { doctorId } : {}) },
  });
  if (!schedules.length) return 0;
  const [closures, leaves] = await Promise.all([
    prisma.hospitalClosure.findMany({ where: { closureDate: { gte: dateOnly(from), lte: dateOnly(to) } } }),
    prisma.doctorLeave.findMany({
      where: { status: 'APPROVED', fromDate: { lte: dateOnly(to) }, toDate: { gte: dateOnly(from) }, ...(doctorId ? { doctorId } : {}) },
    }),
  ]);
  const closureByDate = new Map(closures.map((c) => [dateStr(c.closureDate), c]));
  const rows: {
    doctorId: number; scheduleId: number; sessionDate: Date; startTime: string; endTime: string; roomNo: string; maxPatients: number;
  }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dow = dayOfWeek(d);
    for (const s of schedules) {
      if (s.dayOfWeek !== dow) continue;
      if (closureBlocks(closureByDate.get(d) ?? null, 'channeling', s.startTime, s.endTime)) continue;
      const onLeave = leaves.some((l) => l.doctorId === s.doctorId && dateStr(l.fromDate) <= d && dateStr(l.toDate) >= d);
      if (onLeave) continue;
      rows.push({
        doctorId: s.doctorId, scheduleId: s.id, sessionDate: dateOnly(d), startTime: s.startTime, endTime: s.endTime,
        roomNo: s.roomNo, maxPatients: s.maxPatients,
      });
    }
  }
  if (!rows.length) return 0;
  const r = await prisma.channelSession.createMany({ data: rows, skipDuplicates: true });
  return r.count;
}

/** Make sure sessions exist for the booking window. Cheap to call often. */
let lastEnsure = 0;
export async function ensureUpcomingSessions(force = false) {
  if (!force && Date.now() - lastEnsure < 60_000) return;
  lastEnsure = Date.now();
  const s = await getSettings();
  const today = todayStr();
  await ensureSessions(today, addDays(today, Number(s.bookingDaysAhead) || 30));
}

/** Estimated time a given appointment number is seen. */
export function estimatedTime(startTime: string, appointmentNo: number, avgConsultMins: number) {
  return fromMinutes(toMinutes(startTime) + (appointmentNo - 1) * avgConsultMins);
}

export type SessionAvailability = {
  sessionId: number;
  date: string;
  startTime: string;
  endTime: string;
  roomNo: string;
  maxPatients: number;
  bookedCount: number;
  freeSlots: number;
  nextNo: number;
  nextEstimatedTime: string;
  freeNumbers: { no: number; time: string }[];
  status: string;
  label: 'available' | 'few_left' | 'full' | 'cancelled' | 'past';
};

/** Numbers a patient can still pick in a session (cancelled numbers become free again; today, only times still ahead). */
export function freeNumbersFor(
  s: { startTime: string; maxPatients: number; sessionDate: Date },
  taken: Set<number>,
  avgConsultMins: number,
) {
  const date = dateStr(s.sessionDate);
  const today = todayStr();
  const nowMin = toMinutes(hm());
  const out: { no: number; time: string }[] = [];
  for (let no = 1; no <= s.maxPatients; no++) {
    if (taken.has(no)) continue;
    const time = estimatedTime(s.startTime, no, avgConsultMins);
    if (date === today && toMinutes(time) <= nowMin) continue;
    out.push({ no, time });
  }
  return out;
}

/** Upcoming sessions of a doctor with free numbers. */
export async function doctorAvailability(doctorId: number, from = todayStr(), days = 14): Promise<SessionAvailability[]> {
  await ensureUpcomingSessions();
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) return [];
  const sessions = await prisma.channelSession.findMany({
    where: { doctorId, sessionDate: { gte: dateOnly(from), lte: dateOnly(addDays(from, days)) } },
    orderBy: [{ sessionDate: 'asc' }, { startTime: 'asc' }],
  });
  const active = await prisma.appointment.findMany({
    where: { sessionId: { in: sessions.map((s) => s.id) }, status: { not: 'CANCELLED' } },
    select: { sessionId: true, appointmentNo: true },
  });
  const takenBy = new Map<number, Set<number>>();
  for (const a of active) {
    if (!takenBy.has(a.sessionId!)) takenBy.set(a.sessionId!, new Set());
    takenBy.get(a.sessionId!)!.add(a.appointmentNo);
  }
  const today = todayStr();
  const now = hm();
  return sessions.map((s) => {
    const date = dateStr(s.sessionDate);
    const taken = takenBy.get(s.id) ?? new Set<number>();
    const past = date < today || (date === today && s.endTime <= now) || s.status === 'COMPLETED';
    const freeNumbers = past || s.status === 'CANCELLED' ? [] : freeNumbersFor(s, taken, doctor.avgConsultMins);
    const free = freeNumbers.length;
    const label: SessionAvailability['label'] =
      s.status === 'CANCELLED' ? 'cancelled' : past ? 'past' : free === 0 ? 'full' : free <= Math.max(3, Math.ceil(s.maxPatients * 0.15)) ? 'few_left' : 'available';
    return {
      sessionId: s.id, date, startTime: s.startTime, endTime: s.endTime, roomNo: s.roomNo, maxPatients: s.maxPatients,
      bookedCount: taken.size, freeSlots: free, nextNo: freeNumbers[0]?.no ?? 0,
      nextEstimatedTime: freeNumbers[0]?.time ?? s.startTime, freeNumbers, status: s.status, label,
    };
  });
}
