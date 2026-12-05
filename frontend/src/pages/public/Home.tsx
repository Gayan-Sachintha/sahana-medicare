import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronRight, Mic, Phone, Sparkles, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DoctorTile, SessionLine, StatusDot } from '../../components/DoctorBits';
import { Avatar, Loading } from '../../components/ui';
import { useInfo } from '../../layouts/PublicLayout';
import { api } from '../../lib/api';
import { lkr, localName } from '../../lib/format';
import type { PublicDoctor, PublicQueue } from '../../lib/types';

type HomeData = { doctorsToday: PublicDoctor[]; doctorsSoon: PublicDoctor[]; opd: PublicQueue | null; doctorsOnDuty: number };

export default function Home() {
  const { t } = useTranslation();
  const info = useInfo().data;
  const q = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/home', { auth: 'none' }), refetchInterval: 30_000 });
  const opd = q.data?.opd;
  const shown = q.data?.doctorsToday.length ? q.data.doctorsToday : (q.data?.doctorsSoon ?? []);
  const isToday = !!q.data?.doctorsToday.length;
  const sample = shown.find((d) => d.specialty.nameEn === 'Cardiology') ?? shown[0];

  return (
    <div>
      <section className="bg-gradient-to-b from-brand-50 to-page">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:py-20">
          <div>
            <span className="inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">{t('home.badge')}</span>
            <h1 className="mt-5 text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">{t('home.title')}</h1>
            <p className="mt-4 text-xl font-bold text-brand-700">{t('home.subtitle')}</p>
            <p className="mt-4 max-w-xl text-muted">{t('home.desc')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/assistant" className="rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
                {t('home.chatCta')}
              </Link>
              <Link to="/voice" className="rounded-xl border-2 border-brand-600 px-5 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                {t('home.voiceCta')}
              </Link>
            </div>
            <p className="mt-5 flex items-center gap-2 text-xs text-subtle">
              <Phone className="size-3.5" /> {t('common.noOnlinePayment')} {info && t('common.callUs', { phone: info.hospitalPhone })}
            </p>
          </div>

          <div className="rounded-3xl border border-line bg-white p-5 shadow-xl shadow-brand-900/5">
            <div className="flex items-center gap-3">
              <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Sparkles className="size-4" />
              </div>
              <div>
                <div className="text-sm font-bold">{t('chat.title')}</div>
                <div className="flex items-center gap-1 text-xs text-emerald-600">
                  <span className="size-1.5 rounded-full bg-emerald-500" /> Online
                </div>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5 text-sm text-white">{t('home.previewUser')}</div>
            </div>
            <div className="mt-3 max-w-[85%] rounded-2xl rounded-tl-sm border border-line px-4 py-2.5 text-sm">{t('home.previewBot')}</div>
            {sample && (
              <div className="mt-3 rounded-2xl border border-line p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={sample.fullName} src={sample.photoUrl} size={40} />
                  <div>
                    <div className="text-sm font-bold">
                      {sample.title} {sample.fullName}
                    </div>
                    <div className="text-xs text-subtle">{localName(sample.specialty)}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
                  <StatusDot label={sample.todayLabel} />
                  <SessionLine s={sample.todaySessions[0] ?? sample.nextSession} />
                </div>
                <div className="mt-3 flex items-end justify-between border-t border-line pt-3">
                  <div>
                    <div className="text-xs text-subtle">{t('common.fee')} · {t('common.payAtHospital')}</div>
                    <div className="text-sm font-bold">{lkr(sample.price)}</div>
                  </div>
                  <Link to="/assistant" className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white">
                    {t('common.bookNow')}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <h2 className="text-2xl font-bold">{t('home.whatToDo')}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { to: '/assistant', icon: Sparkles, title: t('home.c1t'), desc: t('home.c1d'), act: t('home.c1a') },
            { to: '/doctors', icon: Stethoscope, title: t('home.c2t'), desc: t('home.c2d'), act: t('home.c2a') },
            { to: '/voice', icon: Mic, title: t('home.c3t'), desc: t('home.c3d'), act: t('home.c3a') },
            { to: '/queue', icon: Activity, title: t('home.c4t'), desc: t('home.c4d'), act: t('home.c4a') },
          ].map((c) => (
            <Link key={c.to} to={c.to} className="group rounded-2xl border border-line bg-white p-5 transition hover:border-brand-300 hover:shadow-md">
              <div className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <c.icon className="size-5" />
              </div>
              <div className="mt-4 font-bold">{c.title}</div>
              <p className="mt-1 text-sm text-subtle">{c.desc}</p>
              <div className="mt-4 flex items-center gap-1 text-sm font-semibold text-brand-700">
                {c.act} <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col gap-6 rounded-3xl bg-brand-950 p-6 text-white sm:p-8 lg:flex-row lg:items-center">
          <div className="flex-1">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-brand-200 uppercase">
              <span className="size-2 rounded-full bg-emerald-400" /> {t('home.live')}
            </div>
            {opd ? (
              <>
                <div className="mt-2 text-2xl font-bold">{t('home.waitNow', { min: opd.stats.newArrivalWaitMins })}</div>
                <p className="mt-1 text-sm text-brand-200">{t('home.predicted')}</p>
              </>
            ) : (
              <div className="mt-2 text-lg font-semibold">{t('home.opdClosed')}</div>
            )}
          </div>
          {opd && (
            <div className="flex gap-8">
              <Num v={opd.nowServing[0] ?? '-'} l={t('home.nowServing')} />
              <Num v={opd.stats.waitingCount} l={t('home.waiting')} />
              <Num v={opd.session.doctorsOnDuty} l={t('home.doctorsOnDuty')} />
            </div>
          )}
          <Link to="/queue" className="rounded-xl border-2 border-white bg-white px-5 py-2.5 text-center text-sm font-semibold text-brand-900 hover:bg-brand-50">
            {t('home.viewQueue')}
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-bold">{isToday || q.isLoading ? t('home.doctorsToday') : t('home.doctorsSoon')}</h2>
          <Link to="/doctors" className="text-sm font-semibold text-brand-700">
            {t('home.seeAll')}
          </Link>
        </div>
        {q.isLoading ? (
          <Loading />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((d) => <DoctorTile key={d.id} d={d} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function Num({ v, l }: { v: string | number; l: string }) {
  return (
    <div className="text-center">
      <div className="text-3xl font-extrabold">{v}</div>
      <div className="mt-1 text-xs text-brand-200">{l}</div>
    </div>
  );
}
