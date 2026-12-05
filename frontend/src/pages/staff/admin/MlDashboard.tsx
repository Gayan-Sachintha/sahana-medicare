import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { BrainCircuit, Lightbulb, RefreshCw, Target, Timer, Users } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Card, Input, Loading, PageHeader, Stat, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateTime, todayLocal } from '../../../lib/format';

type Metrics = { test?: Record<string, { mae: number; rmse: number; r2: number; within_10_min: number; cv_mae?: number }>; feature_importance?: Record<string, number>; data_cleaning?: Record<string, unknown> };
type D = {
  date: string;
  model: { version: string; algorithm: string; maeMinutes: number; trainedAt: string; metrics: Metrics | null } | null;
  service: { online: boolean; rows?: number };
  totalVisits: number;
  cards: { predictedAvgWait: number | null; inQueue: number; mae: number | null; within10: number | null; peak: { hour: number; wait: number | null } | null };
  hourly: { hour: number; predicted: number | null; actual: number | null }[];
  heatmap: (number | null)[][];
  departments: { sessionId: number; department: string; waiting: number; predictedWait: number; status: string }[];
  suggestion: string | null;
};
const h12 = (h: number) => `${((h + 11) % 12) + 1}${h >= 12 ? 'pm' : 'am'}`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FEAT: Record<string, string> = { patients_ahead: 'Patients ahead', hour: 'Hour of day', doctors_on_duty: 'Doctors on duty', arrivals_last_hour: 'Arrivals last hour', avg_consult_mins: 'Avg consult time', weekday: 'Day of week', priority: 'Priority', is_holiday: 'Holiday / Poya' };

export default function MlDashboard() {
  const [date, setDate] = useState(todayLocal());
  const { toast, show, clear } = useToast();
  const q = useQuery({ queryKey: ['ml', date], queryFn: () => api<D>(`/admin/ml/dashboard?date=${date}`), refetchInterval: 60_000 });
  const retrain = useMutation({
    mutationFn: () => api<{ version: string; maeMinutes: number }>('/admin/ml/retrain', { body: {} }),
    onSuccess: (m) => {
      show(`New model ${m.version} trained · MAE ${m.maeMinutes} min`);
      void q.refetch();
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  if (q.isLoading || !q.data) return <Loading />;
  const d = q.data;
  const metrics = d.model?.metrics?.test ?? {};
  const fi = Object.entries(d.model?.metrics?.feature_importance ?? {}).map(([k, v]) => ({ name: FEAT[k] ?? k, value: Math.round(v * 1000) / 10 }));
  const maxHeat = Math.max(1, ...d.heatmap.flat().filter((x): x is number => x != null));

  return (
    <div>
      <PageHeader
        title="Queue prediction (ML)"
        subtitle="How long OPD patients wait, predicted by our machine learning model and checked against real waits."
        actions={
          <>
            <Input type="date" className="w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
            <Button variant="secondary" loading={retrain.isPending} onClick={() => retrain.mutate()}>
              <RefreshCw className="size-4" /> Retrain on our data
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Badge tone={d.service.online ? 'green' : 'red'}>{d.service.online ? 'ML service online' : 'ML service offline · using formula'}</Badge>
        {d.model && (
          <span className="text-subtle">
            Model <b className="text-ink">{d.model.version}</b> · {d.model.algorithm} · trained {dateTime(d.model.trainedAt)} · {d.totalVisits.toLocaleString()} OPD visits in database
          </span>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Predicted wait now" value={d.cards.predictedAvgWait != null ? `~${d.cards.predictedAvgWait} min` : '-'} sub={`${d.cards.inQueue} in queue`} icon={<Timer className="size-5" />} />
        <Stat label="Average error (MAE)" value={d.cards.mae != null ? `±${d.cards.mae} min` : '-'} sub="last 30 days, prediction vs real" icon={<Target className="size-5" />} tone="violet" />
        <Stat label="Within 10 minutes" value={d.cards.within10 != null ? `${d.cards.within10}%` : '-'} sub="of predictions" icon={<BrainCircuit className="size-5" />} tone="sky" />
        <Stat label="Peak hour" value={d.cards.peak ? h12(d.cards.peak.hour) : '-'} sub={d.cards.peak ? `~${d.cards.peak.wait} min expected` : ''} icon={<Users className="size-5" />} tone="amber" />
      </div>
      {d.suggestion && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-5 py-3 text-sm text-brand-900">
          <Lightbulb className="size-5 shrink-0" /> {d.suggestion}
        </div>
      )}

      <div className="mt-6 grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card className="p-5">
          <h2 className="font-bold">Predicted vs actual wait by hour</h2>
          <p className="text-xs text-subtle">Average for patients who arrived in each hour (minutes)</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer>
              <ComposedChart data={d.hourly.map((h) => ({ ...h, label: h12(h.hour) }))}>
                <CartesianGrid vertical={false} stroke="#eaecf0" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} width={30} />
                <Tooltip />
                <Legend />
                <Bar dataKey="predicted" name="Predicted" fill="#2ed3b7" radius={[4, 4, 0, 0]} />
                <Line dataKey="actual" name="Actual" stroke="#053d38" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold">Departments now</h2>
          <div className="mt-3 space-y-2">
            {d.departments.length === 0 && <p className="text-sm text-subtle">No OPD session open.</p>}
            {d.departments.map((x) => (
              <div key={x.sessionId} className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5">
                <div>
                  <div className="font-semibold">{x.department}</div>
                  <div className="text-xs text-subtle">
                    {x.waiting} waiting · ~{x.predictedWait} min
                  </div>
                </div>
                <Badge tone={x.status === 'OVERLOADED' ? 'red' : x.status === 'BUSY' ? 'amber' : x.status === 'QUIET' ? 'green' : 'blue'}>{x.status.toLowerCase()}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card className="overflow-x-auto p-5">
          <h2 className="font-bold">Busy hours (last 4 weeks)</h2>
          <p className="text-xs text-subtle">Average real wait in minutes · darker is longer</p>
          <table className="mt-3 text-xs">
            <thead>
              <tr>
                <th />
                {Array.from({ length: 13 }, (_, i) => i + 7).map((h) => (
                  <th key={h} className="px-1 pb-1 font-medium text-subtle">
                    {h12(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.heatmap.map((row, wd) => (
                <tr key={wd}>
                  <td className="pr-2 font-medium text-subtle">{DAYS[wd]}</td>
                  {row.slice(7, 20).map((v, i) => (
                    <td key={i} className="p-0.5">
                      <div
                        title={v != null ? `${v} min` : 'no data'}
                        className={clsx('grid h-7 w-10 place-items-center rounded-md', v != null && v / maxHeat > 0.55 ? 'text-white' : 'text-ink')}
                        style={{ background: v == null ? '#f2f4f7' : `rgba(14,147,132,${0.12 + (v / maxHeat) * 0.88})` }}
                      >
                        {v ?? ''}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold">Model comparison (test set)</h2>
          <table className="table-base mt-3">
            <thead>
              <tr>
                <th>Model</th>
                <th>MAE</th>
                <th>RMSE</th>
                <th>R²</th>
                <th>±10 min</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(metrics).map(([k, m]) => (
                <tr key={k} className={k === d.model?.algorithm ? 'bg-brand-25 font-semibold' : ''}>
                  <td>
                    {k} {k === d.model?.algorithm && <Badge tone="brand">in use</Badge>}
                  </td>
                  <td>{m.mae}</td>
                  <td>{m.rmse}</td>
                  <td>{m.r2}</td>
                  <td>{m.within_10_min}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {fi.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-bold">What drives the wait (feature importance %)</h3>
              <div className="mt-2 h-52">
                <ResponsiveContainer>
                  <BarChart data={fi} layout="vertical" margin={{ left: 30 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} fontSize={11} width={110} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#0e9384" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Card>
      </div>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
