import type { OpdQueueEntry, OpdShift, QueuePriority } from '@prisma/client';
import { prisma } from '../db.js';
import { conflict, notFound } from '../lib/errors.js';
import { dateOnly, dateStr, hm, localHour, localWeekday, todayStr } from '../lib/dates.js';
import { getSettings } from '../lib/settings.js';
import { getClosure, closureBlocks } from './closures.js';
import { activeModel, predictWaits, type WaitFeatures } from './ml.js';
import { notify } from './notify/index.js';

const PRIORITY_RANK: Record<QueuePriority, number> = { EMERGENCY: 0, PREGNANT: 1, ELDERLY: 1, NORMAL: 2 };
const PRIORITY_FEATURE: Record<QueuePriority, number> = { EMERGENCY: 2, PREGNANT: 1, ELDERLY: 1, NORMAL: 0 };

export const tokenLabel = (prefix: string, n: number) => `${prefix}-${String(n).padStart(3, '0')}`;

export function currentShift(now = new Date()): OpdShift {
  const h = localHour(now);
  if (h >= 6 && h < 13) return 'MORNING';
  if (h >= 13 && h < 19) return 'EVENING';
  return 'NIGHT';
}

const SHIFT_PREFIX: Record<OpdShift, string> = { MORNING: 'A', EVENING: 'B', NIGHT: 'C' };

export const GENERAL_OPD = 'General OPD';

function prefixFor(department: string, shift: OpdShift) {
  if (department === GENERAL_OPD) return SHIFT_PREFIX[shift];
  const letters = department.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean);
  return (letters.length > 1 ? letters[0][0] + letters[1][0] : department.slice(0, 2)).toUpperCase();
}

export async function getOrOpenSession(
  date = todayStr(),
  shift: OpdShift = currentShift(),
  opts: { roomNo?: string; doctorsOnDuty?: number; doctorId?: number; department?: string } = {},
) {
  const department = opts.department?.trim() || GENERAL_OPD;
  const existing = await prisma.opdSession.findUnique({ where: { sessionDate_shift_department: { sessionDate: dateOnly(date), shift, department } } });
  if (existing) return existing;
  const closure = await getClosure(date);
  if (closureBlocks(closure, 'opd')) throw conflict('OPD is closed today');
  return prisma.opdSession.create({
    data: {
      sessionDate: dateOnly(date), shift, department, roomNo: opts.roomNo ?? 'OPD', doctorsOnDuty: opts.doctorsOnDuty ?? 1,
      doctorId: opts.doctorId, tokenPrefix: prefixFor(department, shift),
    },
  });
}

/** The OPD session of a department that is running now (or the last one today). */
export async function liveSession(department = GENERAL_OPD) {
  const today = dateOnly(todayStr());
  const shift = currentShift();
  return (
    (await prisma.opdSession.findUnique({ where: { sessionDate_shift_department: { sessionDate: today, shift, department } } })) ??
    (await prisma.opdSession.findFirst({ where: { sessionDate: today, department, status: 'OPEN' }, orderBy: { id: 'desc' } })) ??
    (await prisma.opdSession.findFirst({ where: { sessionDate: today, department }, orderBy: { id: 'desc' } }))
  );
}

/** All OPD sessions open today (one per department). */
export async function openSessionsToday() {
  const open = await prisma.opdSession.findMany({ where: { sessionDate: dateOnly(todayStr()), status: 'OPEN' }, orderBy: { id: 'desc' } });
  // if an earlier shift was left open, show only the latest session of each department
  const seen = new Set<string>();
  return open.filter((s) => (seen.has(s.department) ? false : (seen.add(s.department), true))).reverse();
}

function sortWaiting(entries: OpdQueueEntry[]) {
  return [...entries].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.arrivalTime.getTime() - b.arrivalTime.getTime());
}

/** Average consultation minutes from the last completed patients (falls back to the setting). */
async function recentAvgConsult(opdSessionId: number, fallback: number) {
  const done = await prisma.opdQueueEntry.findMany({
    where: { opdSessionId, status: 'COMPLETED', consultStartTime: { not: null }, consultEndTime: { not: null } },
    orderBy: { consultEndTime: 'desc' },
    take: 10,
  });
  if (done.length < 3) return fallback;
  const mins = done.map((e) => (e.consultEndTime!.getTime() - e.consultStartTime!.getTime()) / 60000);
  return Math.max(1, mins.reduce((a, b) => a + b, 0) / mins.length);
}

/** Full live state of one OPD session with predicted waits for everyone waiting. */
export async function queueState(opdSessionId: number, opts: { store?: boolean } = {}) {
  const session = await prisma.opdSession.findUnique({ where: { id: opdSessionId }, include: { doctor: { select: { id: true, title: true, fullName: true } } } });
  if (!session) throw notFound('OPD session not found');
  const settings = await getSettings();
  const entries = await prisma.opdQueueEntry.findMany({
    where: { opdSessionId },
    include: { patient: { select: { id: true, fullName: true, phone: true, preferredLanguage: true, email: true } } },
    orderBy: { tokenNo: 'asc' },
  });
  const waiting = sortWaiting(entries.filter((e) => e.status === 'WAITING')) as typeof entries;
  const serving = entries.filter((e) => e.status === 'IN_CONSULTATION');
  const completed = entries.filter((e) => e.status === 'COMPLETED');
  const avgConsult = await recentAvgConsult(opdSessionId, Number(settings.opdAvgConsultMins) || 6);
  const now = new Date();
  const closure = await getClosure(dateStr(session.sessionDate));
  const arrivalsLastHour = entries.filter((e) => now.getTime() - e.arrivalTime.getTime() < 3600_000).length;
  const base = {
    doctors_on_duty: session.doctorsOnDuty, hour: localHour(now), weekday: localWeekday(now), avg_consult_mins: avgConsult,
    is_holiday: closure?.isPoya ? 1 : 0, arrivals_last_hour: arrivalsLastHour,
  };
  const features: WaitFeatures[] = waiting.map((e, i) => ({ ...base, patients_ahead: i + serving.length * 0.5, priority: PRIORITY_FEATURE[e.priority] }));
  // a new walk-in would join at the end
  features.push({ ...base, patients_ahead: waiting.length + serving.length * 0.5, priority: 0 });
  const preds = await predictWaits(features);
  const newArrivalWait = preds.pop()!;
  const model = await activeModel();

  if (opts.store && waiting.length) {
    await prisma.queuePrediction.createMany({
      data: waiting.map((e, i) => ({ queueEntryId: e.id, modelId: preds[i].source === 'ml' ? model?.id ?? null : null, queuePosition: i + 1, predictedWaitMins: preds[i].minutes })),
    });
  }

  const waitsToday = completed
    .concat(serving)
    .filter((e) => e.consultStartTime)
    .map((e) => (e.consultStartTime!.getTime() - e.arrivalTime.getTime()) / 60000);

  return {
    session: {
      id: session.id, date: dateStr(session.sessionDate), shift: session.shift, department: session.department, roomNo: session.roomNo, status: session.status,
      doctorsOnDuty: session.doctorsOnDuty, tokenPrefix: session.tokenPrefix, doctor: session.doctor,
    },
    nowServing: serving.map((e) => ({ id: e.id, token: tokenLabel(session.tokenPrefix, e.tokenNo), patient: e.patient, since: e.consultStartTime, priority: e.priority })),
    waiting: waiting.map((e, i) => ({
      id: e.id, token: tokenLabel(session.tokenPrefix, e.tokenNo), tokenNo: e.tokenNo, position: i + 1, priority: e.priority,
      arrivalTime: e.arrivalTime, patient: e.patient, predictedWaitMins: preds[i].minutes, source: preds[i].source,
    })),
    stats: {
      waitingCount: waiting.length, servingCount: serving.length, completedCount: completed.length, total: entries.length,
      avgConsultMins: Math.round(avgConsult * 10) / 10,
      avgActualWaitMins: waitsToday.length ? Math.round(waitsToday.reduce((a, b) => a + b, 0) / waitsToday.length) : null,
      newArrivalWaitMins: newArrivalWait.minutes, predictionSource: newArrivalWait.source,
      modelVersion: newArrivalWait.source === 'ml' ? newArrivalWait.modelVersion ?? model?.version ?? null : null,
      lastToken: entries.length ? tokenLabel(session.tokenPrefix, Math.max(...entries.map((e) => e.tokenNo))) : null,
    },
    updatedAt: now,
  };
}

/** Public view: no names or phone numbers. */
export function publicQueue(state: Awaited<ReturnType<typeof queueState>>) {
  return {
    session: state.session,
    nowServing: state.nowServing.map((e) => e.token),
    waiting: state.waiting.map((e) => ({ token: e.token, position: e.position, predictedWaitMins: e.predictedWaitMins })),
    stats: state.stats,
    updatedAt: state.updatedAt,
  };
}

/** Add a patient to the OPD queue and give them a token. */
export async function addToQueue(patientId: number, priority: QueuePriority = 'NORMAL', opdSessionId?: number) {
  const session = opdSessionId ? await prisma.opdSession.findUnique({ where: { id: opdSessionId } }) : await getOrOpenSession();
  if (!session) throw notFound('OPD session not found');
  if (session.status === 'CLOSED') throw conflict('This OPD session is closed');
  const already = await prisma.opdQueueEntry.findFirst({ where: { opdSessionId: session.id, patientId, status: { in: ['WAITING', 'IN_CONSULTATION'] } } });
  if (already) throw conflict(`This patient already has token ${tokenLabel(session.tokenPrefix, already.tokenNo)}`);
  const entry = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "OpdSession" WHERE id = ${session.id} FOR UPDATE`;
    const last = await tx.opdQueueEntry.aggregate({ where: { opdSessionId: session.id }, _max: { tokenNo: true } });
    return tx.opdQueueEntry.create({ data: { opdSessionId: session.id, patientId, priority, tokenNo: (last._max.tokenNo ?? 0) + 1 } });
  });
  const state = await queueState(session.id, { store: true });
  const me = state.waiting.find((w) => w.id === entry.id);
  return { entry, token: tokenLabel(session.tokenPrefix, entry.tokenNo), position: me?.position ?? null, predictedWaitMins: me?.predictedWaitMins ?? null };
}

/** Send "your turn is near" SMS to patients who are close to the front (once each). */
async function sendQueueAlerts(opdSessionId: number) {
  const settings = await getSettings();
  const state = await queueState(opdSessionId, { store: true });
  const near = state.waiting.filter((w) => w.position <= Number(settings.queueAlertAhead));
  for (const w of near) {
    const sent = await prisma.notification.count({ where: { queueEntryId: w.id, type: 'QUEUE_ALERT' } });
    if (sent) continue;
    await notify({
      type: 'QUEUE_ALERT', patientId: w.patient.id, phone: w.patient.phone, language: w.patient.preferredLanguage, smsOnly: true,
      queueEntryId: w.id, vars: { token: w.token, ahead: w.position - 1, wait: w.predictedWaitMins, room: state.session.roomNo },
    });
  }
  return state;
}

/** Call the next waiting patient. */
export async function callNext(opdSessionId: number) {
  const entries = await prisma.opdQueueEntry.findMany({ where: { opdSessionId, status: 'WAITING' } });
  const next = sortWaiting(entries)[0];
  if (!next) throw conflict('Nobody is waiting');
  await startConsult(next.id);
  return sendQueueAlerts(opdSessionId);
}

export async function startConsult(entryId: number) {
  const e = await prisma.opdQueueEntry.update({ where: { id: entryId }, data: { status: 'IN_CONSULTATION', consultStartTime: new Date() } });
  // record the real wait against earlier predictions so the dashboard can compare
  const actual = (e.consultStartTime!.getTime() - e.arrivalTime.getTime()) / 60000;
  await prisma.queuePrediction.updateMany({ where: { queueEntryId: e.id }, data: { actualWaitMins: Math.round(actual * 10) / 10 } });
  return e;
}

export async function setEntryStatus(entryId: number, status: 'COMPLETED' | 'SKIPPED' | 'LEFT' | 'WAITING') {
  const e = await prisma.opdQueueEntry.findUnique({ where: { id: entryId } });
  if (!e) throw notFound('Queue entry not found');
  const upd = await prisma.opdQueueEntry.update({
    where: { id: entryId },
    data: { status, ...(status === 'COMPLETED' ? { consultEndTime: new Date() } : {}), ...(status === 'WAITING' ? { arrivalTime: e.arrivalTime } : {}) },
  });
  await sendQueueAlerts(e.opdSessionId);
  return upd;
}

/** Where is this token? Used by patients on the website. Searches every OPD session today. */
export async function findToken(token: string) {
  const t = normalizeToken(token);
  const sessions = await prisma.opdSession.findMany({ where: { sessionDate: dateOnly(todayStr()) }, orderBy: { id: 'desc' } });
  const prefix = t.split('-')[0];
  const session = sessions.find((s) => s.tokenPrefix === prefix && s.status === 'OPEN') ?? sessions.find((s) => s.tokenPrefix === prefix);
  if (!session) return null;
  const state = await queueState(session.id);
  const w = state.waiting.find((x) => x.token === t);
  if (w) return { token: t, status: 'WAITING', position: w.position, predictedWaitMins: w.predictedWaitMins, nowServing: state.nowServing.map((n) => n.token) };
  if (state.nowServing.some((n) => n.token === t)) return { token: t, status: 'IN_CONSULTATION', position: 0, predictedWaitMins: 0, nowServing: state.nowServing.map((n) => n.token) };
  return { token: t, status: 'NOT_FOUND', nowServing: state.nowServing.map((n) => n.token) };
}

export function normalizeToken(token: string) {
  const m = token.toUpperCase().trim().match(/^([A-Z]{1,2})\s*-?\s*(\d{1,3})$/);
  return m ? tokenLabel(m[1], Number(m[2])) : token.toUpperCase().trim();
}

export const nowHm = hm;
