import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, Search, Sparkles, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, XAxis } from 'recharts';
import { useAuth } from '../../auth/AuthContext';
import { Badge, Button, Card, Input, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { clock } from '../../lib/format';
import type { PublicQueue, TokenResult } from '../../lib/types';

type Live = Partial<PublicQueue> & { open: boolean; departments: { department: string; nowServing: string[]; waitingCount: number; waitMins: number }[] };
type Forecast = { source: string; hours: { hour: number; wait: number }[]; nowHour: number };
const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h >= 12 ? 'PM' : 'AM'}`;

export default function Queue() {
  const { t } = useTranslation();
  const { patient } = useAuth();
  const [dept, setDept] = useState('General OPD');
  const [tokenInput, setTokenInput] = useState('');
  const [token, setToken] = useState<string | null>(null);

  const live = useQuery({ queryKey: ['opd-live', dept], queryFn: () => api<Live>(`/opd/live?department=${encodeURIComponent(dept)}`, { auth: 'none' }), refetchInterval: 20_000 });
  const fc = useQuery({ queryKey: ['opd-forecast'], queryFn: () => api<Forecast>('/opd/forecast', { auth: 'none' }), staleTime: 600_000 });
  const mine = useQuery({ queryKey: ['my-queue'], queryFn: () => api<{ open: boolean; entries: TokenResult[] }>('/patient/queue'), enabled: !!patient, refetchInterval: 20_000 });
  const myToken = token ?? mine.data?.entries[0]?.token ?? null;
  const tok = useQuery({ queryKey: ['token', myToken], queryFn: () => api<TokenResult>(`/opd/token/${encodeURIComponent(myToken!)}`, { auth: 'none' }), enabled: !!myToken, refetchInterval: 20_000 });

  const d = live.data;
  const depts = d?.departments?.length ? [...new Set(d.departments.map((x) => x.department))] : ['General OPD'];
  const hours = fc.data?.hours ?? [];
  const sorted = [...hours].sort((a, b) => a.wait - b.wait);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)].wait : 0;
  const quiet = sorted[0];
  const busy = sorted[sorted.length - 1];
  const r = tok.data;
  const totalAhead = r?.status === 'WAITING' ? (r.position ?? 1) - 1 : 0;
  const callAt = r?.status === 'WAITING' && r.predictedWaitMins != null ? clock(new Date(Date.now() + r.predictedWaitMins * 60000)) : null;
  const progress = r?.status === 'WAITING' && d?.stats ? Math.max(5, Math.min(95, Math.round((1 - totalAhead / Math.max(1, d.stats.waitingCount)) * 100))) : r?.status === 'IN_CONSULTATION' ? 100 : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{t('queue.title')}</h1>
          <p className="mt-1 text-sm text-subtle">
            {dept} · {t('queue.subtitle').split('·')[1] ?? t('queue.subtitle')}
            {d?.updatedAt && ` · ${t('queue.updated', { time: clock(d.updatedAt) })}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {depts.map((x) => (
            <button key={x} onClick={() => setDept(x)} className={clsx('rounded-full border px-4 py-1.5 text-sm font-semibold', dept === x ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-muted')}>
              {x}
            </button>
          ))}
        </div>
      </div>

      {live.isLoading ? (
        <Loading />
      ) : !d?.open || !d.stats ? (
        <Card className="mt-6 p-8 text-center">
          <p className="font-semibold">{t('queue.closed')}</p>
          <p className="mt-1 text-sm text-subtle">{t('queue.hours')}</p>
        </Card>
      ) : (
        <>
          <div className="mt-6 grid gap-4 lg:grid-cols-[260px_1fr_300px]">
            <div className="flex flex-col items-center justify-center rounded-2xl bg-brand-950 p-6 text-center text-white">
              <div className="text-xs font-bold tracking-wide text-brand-200 uppercase">{t('queue.nowServing')}</div>
              <div className="mt-2 text-5xl font-extrabold">{d.nowServing?.[0] ?? '-'}</div>
              {d.nowServing && d.nowServing.length > 1 && <div className="mt-1 text-sm text-brand-200">{d.nowServing.slice(1).join(' · ')}</div>}
              <div className="mt-2 text-xs text-brand-200">
                {d.session?.roomNo ? `${t('common.room')} ${d.session.roomNo}` : ''} {d.session?.doctor ? `· ${d.session.doctor.title} ${d.session.doctor.fullName}` : ''}
              </div>
              <div className="mt-5 grid w-full grid-cols-2 gap-2 border-t border-white/10 pt-4 text-center">
                <div>
                  <div className="text-xl font-bold">{d.stats.waitingCount}</div>
                  <div className="text-[11px] text-brand-200">{t('queue.waiting')}</div>
                </div>
                <div>
                  <div className="text-xl font-bold">~{d.stats.newArrivalWaitMins}</div>
                  <div className="text-[11px] text-brand-200">{t('queue.newWait')}</div>
                </div>
              </div>
            </div>

            <Card className="border-2 border-brand-600 p-6">
              {myToken && r && r.status !== 'NOT_FOUND' && r.status !== 'CLOSED' ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-wide text-brand-700 uppercase">{t('queue.findToken')}</span>
                    {r.status === 'WAITING' && <Badge tone="amber">{t('queue.position', { n: totalAhead })}</Badge>}
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-x-10 gap-y-3">
                    <div className="text-5xl font-extrabold">{r.token}</div>
                    {r.status === 'WAITING' ? (
                      <>
                        <div>
                          <div className="text-sm text-subtle">{t('queue.newWait').split(' ')[0]}</div>
                          <div className="text-3xl font-bold text-brand-700">≈ {r.predictedWaitMins} {t('common.minutes')}</div>
                        </div>
                        {callAt && (
                          <div>
                            <div className="text-sm text-subtle">≈</div>
                            <div className="text-3xl font-bold">{callAt}</div>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="font-semibold text-brand-700">{t('queue.beingSeen')}</p>
                    )}
                  </div>
                  <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-gray-100">
                    <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
                  </div>
                  <p className="mt-3 flex items-start gap-1.5 text-xs text-subtle">
                    <Sparkles className="mt-0.5 size-3.5 shrink-0 text-brand-600" />
                    {d.stats.predictionSource === 'ml' ? `${t('queue.model')} ${d.stats.modelVersion ?? ''}` : t('queue.formula')} · {t('queue.howText').split('.')[0]}.
                  </p>
                  <button onClick={() => setToken(null)} className="mt-3 text-xs font-semibold text-brand-700">
                    {t('queue.check')} ↺
                  </button>
                </>
              ) : (
                <>
                  <div className="text-xs font-bold tracking-wide text-brand-700 uppercase">{t('queue.findToken')}</div>
                  <form
                    className="mt-3 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (tokenInput.trim()) setToken(tokenInput.trim().toUpperCase());
                    }}
                  >
                    <Input placeholder={t('queue.tokenPh')} value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} className="text-lg font-bold uppercase" />
                    <Button type="submit">
                      <Search className="size-4" /> {t('queue.check')}
                    </Button>
                  </form>
                  {myToken && r?.status === 'NOT_FOUND' && <p className="mt-3 text-sm text-red-600">{t('queue.notFound')}</p>}
                  <p className="mt-4 text-sm text-subtle">{t('queue.howText')}</p>
                </>
              )}
            </Card>

            <Card className="p-6">
              <div className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Bell className="size-5" />
              </div>
              <div className="mt-3 font-bold">SMS</div>
              <p className="mt-1 text-sm text-subtle">{t('queue.howText').split('.').slice(-2).join('.').trim()}</p>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
            <Card className="p-6">
              <h2 className="font-bold">{t('queue.howTitle')}</h2>
              <p className="text-xs text-subtle">{fc.data?.source === 'ml' ? t('queue.model') : t('queue.formula')}</p>
              {hours.length ? (
                <>
                  <div className="mt-4 h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={hours.map((h) => ({ ...h, label: hourLabel(h.hour) }))} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
                        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval={0} />
                        <Bar dataKey="wait" radius={[6, 6, 0, 0]}>
                          <LabelList dataKey="wait" position="top" fontSize={11} fill="#475467" />
                          {hours.map((h) => (
                            <Cell key={h.hour} fill={h.wait > median ? '#0e9384' : '#ccfbef'} stroke={h.hour === fc.data?.nowHour ? '#053d38' : undefined} strokeWidth={2} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {quiet && busy && (
                    <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-brand-700">
                      <TrendingUp className="size-4" /> {hourLabel(quiet.hour)} ≈ {quiet.wait} {t('common.minutes')} · {hourLabel(busy.hour)} ≈ {busy.wait} {t('common.minutes')}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-4 text-sm text-subtle">{t('common.nothingHere')}</p>
              )}
            </Card>
            <Card className="p-6">
              <h2 className="font-bold">{t('queue.upNext')}</h2>
              <div className="mt-3 divide-y divide-line">
                {d.nowServing?.map((x) => (
                  <div key={`s-${x}`} className="flex items-center justify-between py-2.5">
                    <span className="font-bold">{x}</span>
                    <Badge tone="green">{t('queue.nowServing')}</Badge>
                  </div>
                ))}
                {d.waiting?.slice(0, 8).map((w, i) => (
                  <div key={`w-${w.token}`} className={clsx('flex items-center justify-between py-2.5', w.token === myToken && 'text-brand-700')}>
                    <span className="font-bold">{w.token}</span>
                    <Badge tone={i === 0 ? 'blue' : w.token === myToken ? 'amber' : 'gray'}>{i === 0 ? t('queue.upNext') : `~${w.predictedWaitMins} ${t('common.minutes')}`}</Badge>
                  </div>
                ))}
                {!d.nowServing?.length && !d.waiting?.length && <p className="py-2.5 text-sm text-subtle">{t('common.nothingHere')}</p>}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
