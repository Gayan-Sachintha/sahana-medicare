import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { CheckCircle2, CircleCheck, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useInfo } from '../layouts/PublicLayout';
import { api, errMsg } from '../lib/api';
import { dateMed, dayNum, dayShort, lkr, localName, time12 } from '../lib/format';
import type { Appointment, PublicDoctor, SessionAvailability } from '../lib/types';
import { PhoneVerify } from './PhoneVerify';
import { TimeGrid } from './DoctorBits';
import { Avatar, Button } from './ui';

export function BookingPanel({ doctor, sessions }: { doctor: PublicDoctor; sessions: SessionAvailability[] }) {
  const { t } = useTranslation();
  const { patient } = useAuth();
  const info = useInfo().data;
  const qc = useQueryClient();
  const usable = useMemo(() => sessions.filter((s) => s.label !== 'past' && s.label !== 'cancelled' && s.status !== 'CANCELLED'), [sessions]);
  const [sid, setSid] = useState<number | null>(null);
  const [no, setNo] = useState<{ no: number; time: string } | null>(null);
  const [done, setDone] = useState<Appointment | null>(null);

  useEffect(() => {
    const first = usable.find((s) => s.freeSlots > 0);
    setSid(first?.sessionId ?? null);
    setNo(first?.freeNumbers[0] ?? null);
    setDone(null);
  }, [doctor.id, usable]);

  const s = usable.find((x) => x.sessionId === sid) ?? null;
  const book = useMutation({
    mutationFn: () => api<Appointment>('/patient/appointments', { body: { sessionId: sid, appointmentNo: no?.no, channel: 'WEB' } }),
    onSuccess: (a) => {
      setDone(a);
      void qc.invalidateQueries({ queryKey: ['doctors'] });
      void qc.invalidateQueries({ queryKey: ['doctor', doctor.id] });
      void qc.invalidateQueries({ queryKey: ['my-appointments'] });
    },
  });

  if (done)
    return (
      <div className="text-center">
        <CheckCircle2 className="mx-auto size-14 text-brand-600" />
        <h3 className="mt-3 text-xl font-bold">{t('doctors.bookedTitle')}</h3>
        <p className="mt-2 text-sm text-muted">{t('doctors.bookedText', { no: done.appointmentNo, date: dateMed(done.date), time: time12(done.time), ref: done.referenceNo })}</p>
        <div className="mt-4 rounded-xl bg-brand-50 p-4 text-left text-sm">
          <Row k={t('chat.doctor')} v={`${doctor.title} ${doctor.fullName}`} />
          <Row k={t('chat.dateTime')} v={`${dateMed(done.date)} · ${time12(done.time)}`} />
          <Row k={t('chat.yourNumber')} v={`#${done.appointmentNo}`} />
          <Row k={t('common.room')} v={done.roomNo ?? '-'} />
          <Row k={t('chat.payment')} v={t('chat.payAtCounter', { amount: lkr(done.price) })} />
        </div>
        <Link to="/my/bookings" className="mt-4 inline-block text-sm font-semibold text-brand-700">
          {t('doctors.viewBookings')}
        </Link>
      </div>
    );

  return (
    <div>
      <div className="flex items-center gap-3">
        <Avatar name={doctor.fullName} src={doctor.photoUrl} size={40} />
        <div>
          <div className="text-sm font-bold">
            {doctor.title} {doctor.fullName}
          </div>
          <div className="text-xs text-subtle">
            {localName(doctor.specialty)}
            {s?.roomNo && ` · ${t('common.room')} ${s.roomNo}`}
          </div>
        </div>
      </div>

      {usable.length === 0 ? (
        <p className="mt-6 text-sm text-subtle">{t('doctors.noSessions')}</p>
      ) : (
        <>
          <h4 className="mt-5 mb-2 text-xs font-bold tracking-wide text-subtle uppercase">{t('doctors.selectDate')}</h4>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {usable.map((x) => {
              const off = x.freeSlots === 0;
              return (
                <button
                  key={x.sessionId}
                  disabled={off}
                  onClick={() => {
                    setSid(x.sessionId);
                    setNo(x.freeNumbers[0] ?? null);
                  }}
                  className={clsx(
                    'flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 transition',
                    sid === x.sessionId ? 'border-brand-600 bg-brand-600 text-white' : off ? 'border-line text-gray-300' : 'border-line hover:border-brand-400',
                  )}
                >
                  <span className="text-xs">{dayShort(x.date)}</span>
                  <span className="text-lg font-bold">{dayNum(x.date)}</span>
                </button>
              );
            })}
          </div>
          {s && (
            <>
              <h4 className="mt-5 mb-2 text-xs font-bold tracking-wide text-subtle uppercase">
                {t('doctors.selectTime')} · {time12(s.startTime)} - {time12(s.endTime)}
              </h4>
              <TimeGrid s={s} value={no?.no} onPick={(n, time) => setNo({ no: n, time })} />
            </>
          )}

          <h4 className="mt-5 mb-2 text-xs font-bold tracking-wide text-subtle uppercase">{t('doctors.patientDetails')}</h4>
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

          <div className="mt-4 flex gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
            <CircleCheck className="mt-0.5 size-4 shrink-0" /> {t('doctors.noOnlinePay', { amount: lkr(doctor.price) })}
          </div>

          {s && no && (
            <div className="mt-4 space-y-1.5 text-sm">
              <Row k={t('doctors.appointment')} v={`${dateMed(s.date)} · ${time12(no.time)}`} />
              <Row k={t('doctors.expectedNo')} v={`#${no.no}`} />
              <Row k={t('doctors.channelFee')} v={lkr(doctor.price)} />
            </div>
          )}
          {book.error && <p className="mt-3 text-sm text-red-600">{errMsg(book.error)}</p>}
          <Button className="mt-4 w-full" size="lg" disabled={!patient || !s || !no} loading={book.isPending} onClick={() => book.mutate()}>
            {t('doctors.confirmBooking')}
          </Button>
          {info && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-subtle">
              <Phone className="size-3.5" /> {t('doctors.orCall', { phone: info.hospitalPhone })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-subtle">{k}</span>
      <span className="text-right font-semibold">{v}</span>
    </div>
  );
}
