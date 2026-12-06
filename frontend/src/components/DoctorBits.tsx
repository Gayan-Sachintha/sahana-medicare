import clsx from 'clsx';
import { Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { dateMed, localName, lkr, time12, todayLocal, addDays } from '../lib/format';
import type { PublicDoctor, SessionAvailability } from '../lib/types';
import { Avatar } from './ui';

export function StatusDot({ label }: { label: PublicDoctor['todayLabel'] | SessionAvailability['label'] }) {
  const { t } = useTranslation();
  const map: Record<string, [string, string]> = {
    available: ['bg-emerald-50 text-emerald-700', 'bg-emerald-500'],
    few_left: ['bg-amber-50 text-amber-700', 'bg-amber-500'],
    full: ['bg-gray-100 text-gray-600', 'bg-gray-400'],
    on_leave: ['bg-red-50 text-red-700', 'bg-red-500'],
    not_today: ['bg-gray-100 text-gray-600', 'bg-gray-400'],
  };
  const [cls, dot] = map[label] ?? map.full;
  const text = label === 'available' ? t('common.available') : label === 'few_left' ? t('common.fewLeft') : label === 'full' ? t('common.full') : label === 'on_leave' ? t('status.on_leave') : t('common.notToday');
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold', cls)}>
      <span className={clsx('size-1.5 rounded-full', dot)} />
      {text}
    </span>
  );
}

export function dayWord(date: string, t: (k: string) => string) {
  const today = todayLocal();
  if (date === today) return t('common.today');
  if (date === addDays(today, 1)) return t('common.tomorrow');
  return dateMed(date);
}

export function SessionLine({ s }: { s: SessionAvailability | null }) {
  const { t } = useTranslation();
  if (!s) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <Clock className="size-3.5" />
      {dayWord(s.date, t)} {time12(s.startTime)}
      {s.roomNo && ` · ${t('common.room')} ${s.roomNo}`}
    </span>
  );
}

export function DoctorTile({ d }: { d: PublicDoctor }) {
  const { t } = useTranslation();
  const s = d.todaySessions[0] ?? d.nextSession;
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-white p-5 transition hover:shadow-md">
      <Link to={`/doctors/${d.id}`} className="flex items-center gap-3">
        <Avatar name={d.fullName} src={d.photoUrl} />
        <div className="min-w-0">
          <div className="truncate font-bold">
            {d.title} {d.fullName}
          </div>
          <div className="truncate text-xs text-subtle">
            {localName(d.specialty)} · {d.qualifications}
          </div>
        </div>
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <StatusDot label={d.todayLabel} />
        <SessionLine s={s} />
      </div>
      <div className="mt-4 flex items-end justify-between border-t border-line pt-4">
        <div>
          <div className="text-xs text-subtle">
            {t('common.fee')} · {t('common.payAtHospital')}
          </div>
          <div className="font-bold">{lkr(d.price)}</div>
        </div>
        <Link to={`/doctors?doctor=${d.id}`} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          {t('common.bookNow')}
        </Link>
      </div>
    </div>
  );
}

/** Grid of free numbers with their estimated times. */
export function TimeGrid({ s, value, onPick }: { s: SessionAvailability; value?: number | null; onPick: (no: number, time: string) => void }) {
  const { t } = useTranslation();
  if (!s.freeNumbers.length) return <p className="text-sm text-subtle">{t('chat.noFreeTimes')}</p>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {s.freeNumbers.map((f) => (
        <button
          key={f.no}
          onClick={() => onPick(f.no, f.time)}
          className={clsx('rounded-xl border px-2 py-2 text-center transition', value === f.no ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white hover:border-brand-400')}
        >
          <div className="text-sm font-bold">{time12(f.time)}</div>
          <div className={clsx('text-[11px]', value === f.no ? 'text-brand-100' : 'text-subtle')}>
            {t('common.number')} {f.no}
          </div>
        </button>
      ))}
    </div>
  );
}
