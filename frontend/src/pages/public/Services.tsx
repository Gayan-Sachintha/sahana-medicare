import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { CheckCircle2, Clock, FlaskConical, Info, ScanLine, Stethoscope, Syringe } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { PhoneVerify } from '../../components/PhoneVerify';
import { Badge, Button, Card, Loading, Modal, Tabs } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { addDays, dateMed, dayNum, dayShort, lkr, time12, todayLocal } from '../../lib/format';
import type { Appointment, Service } from '../../lib/types';

const ICON = { LAB: FlaskConical, SCAN: ScanLine, PROCEDURE: Syringe, OTHER: Stethoscope };
export const serviceName = (s: { name: string; nameSi?: string | null; nameTa?: string | null }, lang: string) => (lang === 'si' ? s.nameSi : lang === 'ta' ? s.nameTa : null) || s.name;

export default function Services() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [cat, setCat] = useState<'ALL' | Service['category']>('ALL');
  const q = useQuery({ queryKey: ['services'], queryFn: () => api<Service[]>('/services', { auth: 'none' }) });
  const bookId = params.get('book') ? Number(params.get('book')) : null;
  const booking = q.data?.find((s) => s.id === bookId) ?? null;
  const list = (q.data ?? []).filter((s) => cat === 'ALL' || s.category === cat);
  const cats = (['LAB', 'SCAN', 'PROCEDURE', 'OTHER'] as const).filter((c) => q.data?.some((s) => s.category === c));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight">{t('services.title')}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t('services.subtitle')}</p>
      <Tabs className="mt-6" value={cat} onChange={setCat} items={[{ value: 'ALL', label: t('doctors.all') }, ...cats.map((c) => ({ value: c, label: t(`services.${c}`) }))]} />
      {q.isLoading ? (
        <Loading />
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => {
            const Icon = ICON[s.category];
            return (
              <Card key={s.id} className="flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold">{serviceName(s, i18n.language)}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-subtle">
                      <Badge tone="brand">{t(`services.${s.category}`)}</Badge>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" /> {t('services.mins', { n: s.durationMin })}
                      </span>
                    </div>
                  </div>
                </div>
                {s.description && <p className="mt-3 text-sm text-muted">{s.description}</p>}
                {s.preparation && (
                  <p className="mt-3 flex gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <Info className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      <b>{t('services.prep')}:</b> {s.preparation}
                    </span>
                  </p>
                )}
                <div className="mt-auto flex items-end justify-between pt-4">
                  <div>
                    <div className="text-xs text-subtle">{t('common.payAtHospital')}</div>
                    <div className="font-bold">{lkr(s.price)}</div>
                  </div>
                  {s.needsDoctor ? (
                    <span className="text-right text-xs text-subtle">{t('services.needsDoctor')}</span>
                  ) : s.isOnlineBookable ? (
                    <Button size="sm" onClick={() => setParams({ book: String(s.id) })}>
                      {t('services.book')}
                    </Button>
                  ) : (
                    <span className="text-right text-xs text-subtle">{t('services.onlyAtHospital')}</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={!!booking} onClose={() => setParams({})} title={booking ? serviceName(booking, i18n.language) : ''}>
        {booking && <BookService s={booking} />}
      </Modal>
    </div>
  );
}

function BookService({ s }: { s: Service }) {
  const { t } = useTranslation();
  const { patient } = useAuth();
  const qc = useQueryClient();
  const today = todayLocal();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const [date, setDate] = useState(today);
  const [time, setTime] = useState<string | null>(null);
  const [done, setDone] = useState<Appointment | null>(null);
  const slots = useQuery({ queryKey: ['service-slots', s.id, date], queryFn: () => api<{ closed: boolean; slots: { time: string; free: number; past: boolean }[] }>(`/services/${s.id}/slots?date=${date}`, { auth: 'none' }) });
  useEffect(() => setTime(null), [date]);
  const book = useMutation({
    mutationFn: () => api<Appointment>('/patient/service-bookings', { body: { serviceId: s.id, date, timeSlot: time } }),
    onSuccess: (a) => {
      setDone(a);
      void qc.invalidateQueries({ queryKey: ['service-slots'] });
      void qc.invalidateQueries({ queryKey: ['my-appointments'] });
    },
  });

  if (done)
    return (
      <div className="text-center">
        <CheckCircle2 className="mx-auto size-14 text-brand-600" />
        <h3 className="mt-3 text-xl font-bold">{t('doctors.bookedTitle')}</h3>
        <p className="mt-2 text-sm text-muted">
          {dateMed(done.date)} · {time12(done.time)} · {t('bookings.ref')} {done.referenceNo}
        </p>
        <p className="mt-1 text-sm text-muted">{t('chat.payAtCounter', { amount: lkr(done.price) })}</p>
        <Link to="/my/bookings" className="mt-4 inline-block text-sm font-semibold text-brand-700">
          {t('doctors.viewBookings')}
        </Link>
      </div>
    );

  const free = slots.data?.slots.filter((x) => !x.past) ?? [];
  return (
    <div>
      <h4 className="mb-2 text-xs font-bold tracking-wide text-subtle uppercase">{t('services.pickDate')}</h4>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => (
          <button key={d} onClick={() => setDate(d)} className={clsx('flex w-14 shrink-0 flex-col items-center rounded-xl border py-2', d === date ? 'border-brand-600 bg-brand-600 text-white' : 'border-line hover:border-brand-400')}>
            <span className="text-xs">{dayShort(d)}</span>
            <span className="text-lg font-bold">{dayNum(d)}</span>
          </button>
        ))}
      </div>
      <h4 className="mt-5 mb-2 text-xs font-bold tracking-wide text-subtle uppercase">{t('services.pickTime')}</h4>
      {slots.isLoading ? (
        <Loading className="py-4" />
      ) : slots.data?.closed ? (
        <p className="text-sm text-subtle">{t('services.closedDay')}</p>
      ) : free.every((x) => x.free === 0) ? (
        <p className="text-sm text-subtle">{t('services.noSlots')}</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {free.map((x) => (
            <button
              key={x.time}
              disabled={x.free === 0}
              onClick={() => setTime(x.time)}
              className={clsx('rounded-xl border py-2 text-sm font-semibold', time === x.time ? 'border-brand-600 bg-brand-600 text-white' : x.free === 0 ? 'border-line text-gray-300 line-through' : 'border-line hover:border-brand-400')}
            >
              {time12(x.time)}
            </button>
          ))}
        </div>
      )}
      <div className="mt-5">
        {patient ? (
          <div className="rounded-xl border border-line px-4 py-3 text-sm">
            <div className="font-semibold">{patient.fullName}</div>
            <div className="text-subtle">{patient.phone}</div>
          </div>
        ) : (
          <div className="rounded-xl border border-line p-4">
            <p className="mb-3 text-sm text-muted">{t('doctors.signInToBook')}</p>
            <PhoneVerify compact />
          </div>
        )}
      </div>
      <p className="mt-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">{t('doctors.noOnlinePay', { amount: lkr(s.price) })}</p>
      {book.error && <p className="mt-3 text-sm text-red-600">{errMsg(book.error)}</p>}
      <Button className="mt-4 w-full" size="lg" disabled={!patient || !time} loading={book.isPending} onClick={() => book.mutate()}>
        {t('doctors.confirmBooking')}
      </Button>
    </div>
  );
}
