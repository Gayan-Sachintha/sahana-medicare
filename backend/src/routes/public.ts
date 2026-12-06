import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idParam, parseQuery, zDate } from '../middleware/validate.js';
import { notFound } from '../lib/errors.js';
import { addDays, dateOnly, dateStr, localHour, localWeekday, todayStr } from '../lib/dates.js';
import { doctorAvailability, ensureUpcomingSessions } from '../services/sessions.js';
import { serviceSlots } from '../services/booking.js';
import { getSettings } from '../lib/settings.js';
import { liveSession, publicQueue, queueState, findToken, openSessionsToday, GENERAL_OPD } from '../services/queue.js';
import { getProvider } from '../services/llm/index.js';
import { mlFetch } from '../services/ml.js';
import { cached } from '../lib/cache.js';

export const publicRouter = Router();

/** Public doctor fields only: no fees split, no SLMC-only or admin fields. */
export function publicDoctors(where: { specialtyId?: number; q?: string; date?: string }) {
  return cached(`doctors:${where.specialtyId ?? ''}:${where.q ?? ''}:${where.date ?? todayStr()}`, 15_000, () => loadPublicDoctors(where));
}

async function loadPublicDoctors(where: { specialtyId?: number; q?: string; date?: string }) {
  await ensureUpcomingSessions();
  const date = where.date ?? todayStr();
  const doctors = await prisma.doctor.findMany({
    where: {
      isActive: true,
      isVisibleToPatients: true,
      ...(where.specialtyId ? { specialtyId: where.specialtyId } : {}),
      ...(where.q
        ? {
            OR: [
              { fullName: { contains: where.q, mode: 'insensitive' } },
              { specialty: { nameEn: { contains: where.q, mode: 'insensitive' } } },
              { specialty: { nameSi: { contains: where.q } } },
              { specialty: { nameTa: { contains: where.q } } },
            ],
          }
        : {}),
    },
    include: { specialty: true, schedules: { where: { isActive: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] } },
    orderBy: { fullName: 'asc' },
  });
  const leaves = await prisma.doctorLeave.findMany({
    where: { status: 'APPROVED', fromDate: { lte: dateOnly(date) }, toDate: { gte: dateOnly(date) } },
  });
  return Promise.all(
    doctors.map(async (d) => {
      const sessions = (await doctorAvailability(d.id, date, 14)).filter((s) => s.label !== 'past' && s.label !== 'cancelled');
      const todays = sessions.filter((s) => s.date === date);
      const next = sessions.find((s) => s.freeSlots > 0) ?? null;
      const onLeave = leaves.some((l) => l.doctorId === d.id);
      const todayLabel = onLeave ? 'on_leave' : todays.length ? (todays.some((s) => s.freeSlots > 0) ? (todays[0].label === 'few_left' ? 'few_left' : 'available') : 'full') : 'not_today';
      return {
        id: d.id, title: d.title, fullName: d.fullName, gender: d.gender, photoUrl: d.photoUrl, qualifications: d.qualifications,
        experienceYears: d.experienceYears, languagesSpoken: d.languagesSpoken.split(',').map((s) => s.trim()),
        bioEn: d.bioEn, bioSi: d.bioSi, bioTa: d.bioTa,
        specialty: { id: d.specialty.id, nameEn: d.specialty.nameEn, nameSi: d.specialty.nameSi, nameTa: d.specialty.nameTa },
        price: Number(d.channelingPrice), todayLabel, nextSession: next, todaySessions: todays,
        schedule: d.schedules.map(({ dayOfWeek, startTime, endTime, roomNo }) => ({ dayOfWeek, startTime, endTime, roomNo })),
      };
    }),
  );
}

publicRouter.get('/info', async (_req, res) => {
  const s = await getSettings();
  res.json({
    hospitalName: s.hospitalName, hospitalPhone: s.hospitalPhone, hospitalEmail: s.hospitalEmail, hospitalAddress: s.hospitalAddress,
    serviceOpenFrom: s.serviceOpenFrom, serviceOpenTo: s.serviceOpenTo, bookingDaysAhead: s.bookingDaysAhead,
    chatbotCanBook: s.chatbotCanBook, voiceBookingEnabled: s.voiceBookingEnabled, aiProvider: getProvider().name, today: todayStr(),
  });
});

publicRouter.get('/specialties', async (_req, res) => {
  const list = await prisma.specialty.findMany({
    orderBy: { nameEn: 'asc' },
    include: { _count: { select: { doctors: { where: { isActive: true, isVisibleToPatients: true } } } } },
  });
  res.json(list.map(({ keywords: _k, ...s }) => s));
});

publicRouter.get('/doctors', async (req, res) => {
  const q = parseQuery(z.object({ specialtyId: z.coerce.number().int().optional(), q: z.string().optional(), date: zDate.optional() }), req.query);
  res.json(await publicDoctors(q));
});

publicRouter.get('/doctors/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const [d] = (await publicDoctors({})).filter((x) => x.id === id);
  if (!d) throw notFound('Doctor not found');
  const days = await doctorAvailability(id, todayStr(), 21);
  res.json({ ...d, sessions: days.filter((s) => s.label !== 'past') });
});

publicRouter.get('/doctors/:id/availability', async (req, res) => {
  const q = parseQuery(z.object({ from: zDate.optional(), days: z.coerce.number().int().min(1).max(60).optional() }), req.query);
  res.json(await doctorAvailability(idParam(req.params.id), q.from ?? todayStr(), q.days ?? 14));
});

publicRouter.get('/services', async (_req, res) => {
  const list = await prisma.service.findMany({ where: { isActive: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  res.json(
    list.map((s) => ({
      id: s.id, name: s.name, nameSi: s.nameSi, nameTa: s.nameTa, description: s.description, category: s.category, price: Number(s.price),
      durationMin: s.durationMin, isOnlineBookable: s.isOnlineBookable, needsDoctor: s.needsDoctor, preparation: s.preparation,
    })),
  );
});

publicRouter.get('/services/:id/slots', async (req, res) => {
  const q = parseQuery(z.object({ date: zDate }), req.query);
  const r = await serviceSlots(idParam(req.params.id), q.date);
  res.json({ closed: r.closed, slots: r.slots, dayBooked: r.dayBooked, dailyLimit: r.service.dailyLimit });
});

publicRouter.get('/closures', async (req, res) => {
  const q = parseQuery(z.object({ from: zDate.optional(), to: zDate.optional() }), req.query);
  const from = q.from ?? todayStr();
  const to = q.to ?? addDays(from, 60);
  const list = await prisma.hospitalClosure.findMany({ where: { closureDate: { gte: dateOnly(from), lte: dateOnly(to) } }, orderBy: { closureDate: 'asc' } });
  res.json(list.map(({ createdByUserId: _c, ...c }) => ({ ...c, closureDate: dateStr(c.closureDate) })));
});

publicRouter.get('/home', async (_req, res) => {
  const doctors = await publicDoctors({});
  const today = doctors.filter((d) => d.todayLabel !== 'not_today').slice(0, 6);
  // late in the day (or on a closed day) show who is free next instead of an empty list
  const soon = today.length
    ? []
    : doctors
        .filter((d) => d.nextSession)
        .sort((a, b) => `${a.nextSession!.date}${a.nextSession!.startTime}`.localeCompare(`${b.nextSession!.date}${b.nextSession!.startTime}`))
        .slice(0, 6);
  const session = await liveSession();
  const opd = session ? publicQueue(await queueState(session.id)) : null;
  const onDuty = doctors.filter((d) => d.todayLabel === 'available' || d.todayLabel === 'few_left' || d.todayLabel === 'full').length;
  res.json({ doctorsToday: today, doctorsSoon: soon, opd, doctorsOnDuty: onDuty });
});

// ---- OPD live queue (public: tokens only, no names) ----
publicRouter.get('/opd/live', async (req, res) => {
  const department = typeof req.query.department === 'string' ? req.query.department : GENERAL_OPD;
  const open = await openSessionsToday();
  const departments = await Promise.all(
    open.map(async (s) => {
      const st = await queueState(s.id);
      return { department: s.department, nowServing: st.nowServing.map((n) => n.token), waitingCount: st.stats.waitingCount, waitMins: st.stats.newArrivalWaitMins };
    }),
  );
  const session = await liveSession(department);
  if (!session) return res.json({ open: false, departments });
  res.json({ open: session.status === 'OPEN', ...publicQueue(await queueState(session.id)), departments });
});

publicRouter.get('/opd/token/:token', async (req, res) => {
  const r = await findToken(String(req.params.token));
  res.json(r ?? { status: 'CLOSED' });
});

/** "Best time to visit": expected wait for a new walk-in at each hour today (ML forecast, or the last 4 weeks' average). */
publicRouter.get('/opd/forecast', async (_req, res) => {
  const weekday = localWeekday(new Date());
  const live = await liveSession();
  let source: 'ml' | 'history' = 'history';
  let hours: { hour: number; wait: number }[] = [];
  try {
    const r = await mlFetch('/forecast', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ weekday, doctors_on_duty: live?.doctorsOnDuty ?? 1 }),
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok) {
      hours = ((await r.json()) as { hours: { hour: number; predicted_wait: number }[] }).hours.map((h) => ({ hour: h.hour, wait: Math.round(h.predicted_wait) }));
      if (hours.length) source = 'ml';
    }
  } catch {
    /* ML service offline: use history */
  }
  if (!hours.length) {
    const entries = await prisma.opdQueueEntry.findMany({
      where: { arrivalTime: { gte: new Date(Date.now() - 28 * 24 * 3600_000) }, consultStartTime: { not: null } },
      select: { arrivalTime: true, consultStartTime: true },
    });
    const sums = new Map<number, { s: number; n: number }>();
    for (const e of entries) {
      if (localWeekday(e.arrivalTime) !== weekday) continue;
      const h = localHour(e.arrivalTime);
      const c = sums.get(h) ?? { s: 0, n: 0 };
      c.s += (e.consultStartTime!.getTime() - e.arrivalTime.getTime()) / 60000;
      c.n++;
      sums.set(h, c);
    }
    hours = [...sums.entries()].sort((a, b) => a[0] - b[0]).map(([hour, c]) => ({ hour, wait: Math.round(c.s / c.n) }));
  }
  res.json({ source, hours, nowHour: localHour(new Date()) });
});
