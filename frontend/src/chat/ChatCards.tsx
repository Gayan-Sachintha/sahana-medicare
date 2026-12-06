import clsx from 'clsx';
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Headphones, Phone, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { dayWord } from '../components/DoctorBits';
import { Avatar, Badge, Button, Input, statusTone } from '../components/ui';
import { api, errMsg } from '../lib/api';
import { dateMed, lkr, localName, time12 } from '../lib/format';
import type { ChatCard, DoctorCard, SessionAvailability } from '../lib/types';
import type { ChatAction } from './useChat';

type Handlers = {
  send: (x: { text?: string; action?: ChatAction; label?: string }) => void;
  confirm: (b: { sessionId: number; appointmentNo?: number; fullName?: string; phone?: string; code?: string }) => Promise<unknown>;
  active: boolean; // only the latest bot message is interactive
};

export function ChatCardView({ card, h }: { card: ChatCard; h: Handlers }) {
  switch (card.type) {
    case 'quick_replies':
      return <QuickReplies card={card} h={h} />;
    case 'doctors':
      return (
        <div className="space-y-3">
          {card.doctors.map((d) => (
            <DoctorChatCard key={d.id} d={d} focusDate={card.focusDate} h={h} />
          ))}
        </div>
      );
    case 'booking_proposal':
      return <Proposal card={card} h={h} />;
    case 'booking_confirmed':
      return <Confirmed card={card} />;
    case 'opd':
      return <OpdCard card={card} h={h} />;
    case 'queue_token':
      return <TokenCard card={card} />;
    case 'services':
      return <ServicesCard card={card} />;
    case 'my_bookings':
      return <MyBookingsCard card={card} />;
    case 'emergency':
      return <Emergency />;
    case 'handover':
      return <Handover />;
    default:
      return null;
  }
}

function QuickReplies({ card, h }: { card: Extract<ChatCard, { type: 'quick_replies' }>; h: Handlers }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string[]>([]);
  const multi = card.groups.some((g) => g.multi);
  return (
    <div className="space-y-3">
      {card.groups.map((g, gi) => (
        <div key={gi}>
          {g.label && <div className="mb-1.5 text-xs font-semibold text-subtle">{g.label}</div>}
          <div className="flex flex-wrap gap-2">
            {g.options.map((o) => {
              const on = picked.includes(o);
              return (
                <button
                  key={o}
                  disabled={!h.active}
                  onClick={() => (g.multi ? setPicked((p) => (on ? p.filter((x) => x !== o) : [...p, o])) : h.send({ text: o }))}
                  className={clsx('rounded-full border px-3 py-1.5 text-sm font-medium transition disabled:opacity-60', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-200 bg-white text-brand-800 hover:bg-brand-50')}
                >
                  {o}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {multi && h.active && (
        <div className="flex items-center gap-3">
          <Button size="sm" disabled={!picked.length} onClick={() => h.send({ text: picked.join(', ') })}>
            {t('chat.sendPicked')}
          </Button>
          <span className="text-xs text-subtle">{t('chat.multiHint')}</span>
        </div>
      )}
    </div>
  );
}

function pickSession(d: DoctorCard, focus?: string): SessionAvailability | undefined {
  const free = d.sessions.filter((s) => s.freeSlots > 0);
  return (focus ? free.find((s) => s.date >= focus) : undefined) ?? free[0];
}

function DoctorChatCard({ d, focusDate, h }: { d: DoctorCard; focusDate?: string; h: Handlers }) {
  const { t } = useTranslation();
  const first = pickSession(d, focusDate);
  const [sid, setSid] = useState(first?.sessionId);
  const s = d.sessions.find((x) => x.sessionId === sid);
  const days = d.sessions.filter((x) => x.freeSlots > 0).slice(0, 6);
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-3">
        <Avatar name={d.name} src={d.photoUrl} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{d.name}</div>
          <div className="truncate text-xs text-subtle">
            {localName(d.specialty)} · {d.qualifications}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-bold">{lkr(d.price)}</div>
          <div className="text-[11px] text-subtle">{t('common.payAtHospital')}</div>
        </div>
      </div>
      {days.length > 1 && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto">
          {days.map((x) => (
            <button key={x.sessionId} onClick={() => setSid(x.sessionId)} className={clsx('shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold', x.sessionId === sid ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-line text-muted')}>
              {dayWord(x.date, t)}
            </button>
          ))}
        </div>
      )}
      {s ? (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" /> {dayWord(s.date, t)} · {time12(s.startTime)} - {time12(s.endTime)}
            </span>
            {s.roomNo && (
              <span>
                {t('common.room')} {s.roomNo}
              </span>
            )}
            <Badge tone={s.label === 'few_left' ? 'amber' : 'green'}>
              {s.freeSlots} {t('common.free')}
            </Badge>
          </div>
          <div className="mt-2 text-xs font-semibold text-subtle">{t('chat.freeTimes')}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {s.freeNumbers.slice(0, 8).map((f) => (
              <button
                key={f.no}
                disabled={!h.active}
                onClick={() => h.send({ action: { type: 'propose', sessionId: s.sessionId, appointmentNo: f.no }, label: `${t('chat.bookTime', { time: time12(f.time) })} · ${d.name}` })}
                className="rounded-lg border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-50 disabled:opacity-50"
              >
                {time12(f.time)} <span className="font-normal text-subtle">#{f.no}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-subtle">{t('chat.noFreeTimes')}</p>
      )}
      {h.active && (
        <button onClick={() => h.send({ action: { type: 'free_days', doctorId: d.id }, label: `${t('chat.otherDays')} · ${d.name}` })} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
          <CalendarDays className="size-3.5" /> {t('chat.otherDays')}
        </button>
      )}
    </div>
  );
}

function Proposal({ card, h }: { card: Extract<ChatCard, { type: 'booking_proposal' }>; h: Handlers }) {
  const { t, i18n } = useTranslation();
  const { patient } = useAuth();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState<{ isNew: boolean; devCode?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const guest = !patient;

  async function sendCode() {
    setErr(null);
    setBusy(true);
    try {
      setCodeSent(await api<{ isNew: boolean; devCode?: string }>('/auth/patient/request-code', { body: { phone, language: i18n.language }, auth: 'none' }));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    setErr(null);
    setBusy(true);
    try {
      await h.confirm({ sessionId: card.sessionId, appointmentNo: card.appointmentNo, ...(guest ? { phone, code, fullName: name || undefined } : {}) });
      setDone(true);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border-2 border-brand-200 bg-white p-4">
      <div className="font-bold">{t('chat.confirmTitle')}</div>
      <div className="mt-3 space-y-1.5 text-sm">
        <Row k={t('chat.doctor')} v={`${card.doctor.name} · ${localName(card.doctor.specialty)}`} />
        <Row k={t('chat.dateTime')} v={`${dateMed(card.session.date)} · ${time12(card.time)}`} />
        <Row k={t('chat.yourNumber')} v={`#${card.appointmentNo}${card.session.roomNo ? ` · ${t('common.room')} ${card.session.roomNo}` : ''}`} />
        {patient && <Row k={t('chat.patient')} v={`${patient.fullName} · ${patient.phone}`} />}
        <Row k={t('chat.payment')} v={t('chat.payAtCounter', { amount: lkr(card.price) })} />
      </div>
      {done ? null : !h.active ? null : (
        <>
          {guest && (
            <div className="mt-4 space-y-2 rounded-xl bg-gray-50 p-3">
              <div className="text-xs font-semibold text-muted">{t('chat.verifyPhone')}</div>
              {!codeSent ? (
                <div className="flex gap-2">
                  <Input inputMode="tel" placeholder="07X XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  <Button size="sm" className="h-auto shrink-0" onClick={sendCode} loading={busy} disabled={phone.replace(/\D/g, '').length < 9}>
                    {t('chat.sendCode')}
                  </Button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-subtle">{t('chat.codeSent', { phone })}</p>
                  {codeSent.devCode && <p className="text-xs text-amber-700">{t('signin.devCode', { code: codeSent.devCode })}</p>}
                  {codeSent.isNew && <Input placeholder={t('common.fullName')} value={name} onChange={(e) => setName(e.target.value)} />}
                  <Input inputMode="numeric" maxLength={6} placeholder={t('chat.smsCode')} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                </>
              )}
            </div>
          )}
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={confirm} loading={busy && (!guest || !!codeSent)} disabled={guest && (!codeSent || code.length < 6 || (codeSent.isNew && name.trim().length < 2))}>
              {t('chat.confirmBooking')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => h.send({ action: { type: 'free_days', doctorId: card.doctor.id }, label: t('chat.changeTime') })}>
              {t('chat.changeTime')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Confirmed({ card }: { card: Extract<ChatCard, { type: 'booking_confirmed' }> }) {
  const { t } = useTranslation();
  const a = card.appointment;
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <div className="flex items-center gap-2 font-bold text-emerald-800">
        <CheckCircle2 className="size-5" /> {t('chat.booked')} · {a.referenceNo}
      </div>
      <div className="mt-2 space-y-1 text-sm">
        {a.doctor && <Row k={t('chat.doctor')} v={`${a.doctor.title} ${a.doctor.fullName}`} />}
        <Row k={t('chat.dateTime')} v={`${dateMed(a.date)} · ${time12(a.time)}`} />
        <Row k={t('chat.yourNumber')} v={`#${a.appointmentNo}${a.roomNo ? ` · ${t('common.room')} ${a.roomNo}` : ''}`} />
        <Row k={t('chat.payment')} v={t('chat.payAtCounter', { amount: lkr(a.price) })} />
      </div>
      <Link to="/my/bookings" className="mt-3 inline-block text-sm font-semibold text-emerald-800 underline">
        {t('doctors.viewBookings')}
      </Link>
    </div>
  );
}

function OpdCard({ card, h }: { card: Extract<ChatCard, { type: 'opd' }>; h: Handlers }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl bg-brand-950 p-4 text-white">
      <div className="text-xs font-bold tracking-wide text-brand-200 uppercase">{t('chat.queueNow')}</div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="text-xl font-extrabold">{card.nowServing[0] ?? '-'}</div>
          <div className="text-[11px] text-brand-200">{t('queue.nowServing')}</div>
        </div>
        <div>
          <div className="text-xl font-extrabold">{card.waitingCount}</div>
          <div className="text-[11px] text-brand-200">{t('queue.waiting')}</div>
        </div>
        <div>
          <div className="text-xl font-extrabold">~{card.waitMins}</div>
          <div className="text-[11px] text-brand-200">{t('common.minutes')}</div>
        </div>
      </div>
      <div className="mt-3 flex gap-3 text-xs">
        <Link to="/queue" className="font-semibold text-brand-200 underline">
          {t('home.viewQueue')}
        </Link>
        {h.active && (
          <button className="font-semibold text-brand-200 underline" onClick={() => h.send({ action: { type: 'opd' }, label: t('chat.queueNow') })}>
            {t('common.retry')}
          </button>
        )}
      </div>
    </div>
  );
}

function TokenCard({ card }: { card: Extract<ChatCard, { type: 'queue_token' }> }) {
  const { t } = useTranslation();
  const r = card.result;
  return (
    <div className="rounded-2xl border border-line bg-white p-4 text-sm">
      <div className="text-xs font-semibold text-subtle">{t('chat.tokenStatus')}</div>
      <div className="mt-1 text-2xl font-extrabold">{r.token}</div>
      <div className="mt-1 text-muted">
        {r.status === 'WAITING' ? `${t('queue.position', { n: (r.position ?? 1) - 1 })} · ${t('queue.yourWait', { min: r.predictedWaitMins })}` : r.status === 'IN_CONSULTATION' ? t('queue.beingSeen') : r.status === 'CLOSED' ? t('queue.closed') : t('queue.notFound')}
      </div>
      {r.nowServing?.length ? (
        <div className="mt-2 text-xs text-subtle">
          {t('queue.nowServing')}: {r.nowServing.join(', ')}
        </div>
      ) : null}
    </div>
  );
}

function ServicesCard({ card }: { card: Extract<ChatCard, { type: 'services' }> }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-line bg-white p-2">
      <div className="px-2 pt-1 pb-2 text-xs font-semibold text-subtle">{t('chat.services')}</div>
      {card.services.map((s) => (
        <Link key={s.id} to={`/services?book=${s.id}`} className="flex items-center justify-between rounded-xl px-2 py-2 text-sm hover:bg-gray-50">
          <span className="font-medium">{s.name}</span>
          <span className="font-semibold">{lkr(s.price)}</span>
        </Link>
      ))}
    </div>
  );
}

function MyBookingsCard({ card }: { card: Extract<ChatCard, { type: 'my_bookings' }> }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-line bg-white p-2">
      <div className="px-2 pt-1 pb-2 text-xs font-semibold text-subtle">{t('chat.myBookings')}</div>
      {card.bookings.length === 0 && <p className="px-2 pb-2 text-sm text-subtle">{t('bookings.none')}</p>}
      {card.bookings.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 text-sm">
          <div>
            <div className="font-medium">{a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : a.service?.name}</div>
            <div className="text-xs text-subtle">
              {dateMed(a.date)} · {time12(a.time)} · #{a.appointmentNo ?? '-'}
            </div>
          </div>
          <Badge tone={statusTone(a.status)}>{t(`bookings.${a.status}`)}</Badge>
        </div>
      ))}
      <Link to="/my/bookings" className="block px-2 py-1 text-xs font-semibold text-brand-700">
        {t('doctors.viewBookings')}
      </Link>
    </div>
  );
}

function Emergency() {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-800">
      <div className="flex items-center gap-2 font-bold">
        <AlertTriangle className="size-5" /> {t('chat.emergencyTitle')}
      </div>
      <p className="mt-1 text-sm">{t('chat.emergencyText')}</p>
      <a href="tel:1990" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">
        <Phone className="size-4" /> {t('chat.callAmbulance')}
      </a>
    </div>
  );
}

function Handover() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
      <Headphones className="size-5" /> {t('chat.handover')}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-subtle">{k}</span>
      <span className="text-right font-semibold">{v}</span>
    </div>
  );
}

export { Stethoscope };
