import cron, { type ScheduledTask } from 'node-cron';
import { prisma } from './db.js';
import { config } from './config.js';
import { addDays, dateOnly, hm, todayStr, toMinutes } from './lib/dates.js';
import { ensureUpcomingSessions, estimatedTime } from './services/sessions.js';
import { notifyAppointment } from './services/notify/index.js';
import { getSettings } from './lib/settings.js';

/** Send reminders a few hours before each appointment (once per appointment). */
export async function sendReminders() {
  const s = await getSettings();
  const today = todayStr();
  const now = toMinutes(hm());
  const appts = await prisma.appointment.findMany({
    where: { bookingDate: dateOnly(today), status: 'BOOKED', notifications: { none: { type: 'REMINDER' } } },
    include: { session: { include: { doctor: true } } },
  });
  for (const a of appts) {
    const time = a.session ? estimatedTime(a.session.startTime, a.appointmentNo, a.session.doctor.avgConsultMins) : a.timeSlot;
    if (!time) continue;
    const minsLeft = toMinutes(time) - now;
    if (minsLeft > 0 && minsLeft <= Number(s.reminderHoursBefore) * 60) await notifyAppointment(a.id, 'REMINDER');
  }
}

/** Close yesterday's sessions and mark people who never came as no-show. */
export async function closeOldSessions() {
  const yesterday = dateOnly(addDays(todayStr(), -1));
  await prisma.appointment.updateMany({ where: { bookingDate: { lte: yesterday }, status: 'BOOKED' }, data: { status: 'NO_SHOW' } });
  await prisma.appointment.updateMany({ where: { bookingDate: { lte: yesterday }, status: { in: ['CHECKED_IN', 'IN_CONSULTATION'] } }, data: { status: 'COMPLETED' } });
  await prisma.channelSession.updateMany({ where: { sessionDate: { lte: yesterday }, status: { in: ['SCHEDULED', 'ONGOING'] } }, data: { status: 'COMPLETED' } });
  await prisma.opdSession.updateMany({ where: { sessionDate: { lte: yesterday }, status: 'OPEN' }, data: { status: 'CLOSED' } });
  // sign-in codes are useless after 5 minutes; do not keep them
  await prisma.otpCode.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3600_000) } } });
}

const tasks: ScheduledTask[] = [];

export function stopJobs() {
  for (const t of tasks.splice(0)) void t.stop();
}

export function startJobs() {
  const opts = { timezone: config.tz };
  tasks.push(cron.schedule('*/10 * * * *', () => void sendReminders().catch((e) => console.error('reminders', e)), opts));
  tasks.push(cron.schedule('5 0 * * *', () => void closeOldSessions().then(() => ensureUpcomingSessions(true)).catch((e) => console.error('nightly', e)), opts));
  void ensureUpcomingSessions(true).catch((e) => console.error('sessions', e));
}
