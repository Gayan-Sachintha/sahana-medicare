import { useQuery } from '@tanstack/react-query';
import { Download, Landmark, Stethoscope, TrendingUp, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Card, Input, Loading, PageHeader, Select, Stat } from '../../../components/ui';
import { api } from '../../../lib/api';
import { dateMed, lkr, todayLocal } from '../../../lib/format';
import { useStaffDoctors } from '../Appointments';

type R = {
  from: string; to: string;
  totals: { collected: number; hospitalIncome: number; doctorFees: number; patients: number; avgPerVisit: number; previousCollected: number; doctorsToSettle: number };
  daily: { date: string; hospital: number; doctor: number }[];
  closures: { date: string; reason: string }[];
  byDoctor: { doctorId: number | null; name: string; specialty: string; patients: number; collected: number; doctorFee: number; hospitalFee: number; settlement: string }[];
  byService: { name: string; amount: number }[];
  heatmap: number[][];
  channels: Record<string, number>;
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const h12 = (h: number) => `${((h + 11) % 12) + 1}${h >= 12 ? 'p' : 'a'}`;

function csv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => (typeof c === 'string' && /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

export default function Revenue() {
  const today = todayLocal();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [doctorId, setDoctorId] = useState('');
  const docs = useStaffDoctors();
  const q = useQuery({ queryKey: ['revenue', from, to, doctorId], queryFn: () => api<R>(`/admin/reports/revenue?from=${from}&to=${to}${doctorId ? `&doctorId=${doctorId}` : ''}`) });
  const d = q.data;
  const change = d && d.totals.previousCollected ? Math.round(((d.totals.collected - d.totals.previousCollected) / d.totals.previousCollected) * 100) : null;
  const maxHeat = d ? Math.max(1, ...d.heatmap.flat()) : 1;

  const download = () => {
    if (!d) return;
    const text = csv([
      ['Doctor', 'Specialty', 'Patients', 'Collected', 'Doctor fee', 'Hospital fee', 'Settlement'],
      ...d.byDoctor.map((r) => [r.name, r.specialty, r.patients, r.collected, r.doctorFee, r.hospitalFee, r.settlement]),
      [],
      ['Date', 'Hospital income', 'Doctor fees'],
      ...d.daily.map((x) => [x.date, x.hospital, x.doctor]),
    ]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `revenue_${from}_${to}.csv`;
    a.click();
  };

  return (
    <div>
      <PageHeader
        title="Revenue & analytics"
        subtitle="Money collected at the counter, split into doctor fees and hospital income."
        actions={
          <>
            <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            <Select className="w-auto" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">All doctors</option>
              {docs.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title} {x.fullName}
                </option>
              ))}
            </Select>
            <Button variant="secondary" onClick={download} disabled={!d}>
              <Download className="size-4" /> CSV
            </Button>
          </>
        }
      />
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Total collected" value={lkr(d.totals.collected)} sub={change != null ? `${change >= 0 ? '+' : ''}${change}% vs previous period` : ''} icon={<Wallet className="size-5" />} />
            <Stat label="Hospital income" value={lkr(d.totals.hospitalIncome)} sub="after doctor fees" icon={<Landmark className="size-5" />} tone="sky" />
            <Stat label="Doctor fees" value={lkr(d.totals.doctorFees)} sub={`${d.totals.doctorsToSettle} doctor(s) still to pay`} icon={<Stethoscope className="size-5" />} tone="violet" />
            <Stat label="Paid visits" value={d.totals.patients.toLocaleString()} sub={`avg ${lkr(d.totals.avgPerVisit)} per visit`} icon={<Users className="size-5" />} tone="amber" />
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-[1fr_360px]">
            <Card className="p-5">
              <h2 className="font-bold">Daily income</h2>
              <p className="text-xs text-subtle">{d.closures.length ? `Closed: ${d.closures.map((c) => `${dateMed(c.date)} (${c.reason})`).join(', ')}` : 'Hospital and doctor share per day'}</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer>
                  <BarChart data={d.daily.map((x) => ({ ...x, label: x.date.slice(8) }))}>
                    <CartesianGrid vertical={false} stroke="#eaecf0" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} width={50} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(v) => lkr(Number(v))} labelFormatter={(_l, p) => (p?.[0] ? dateMed((p[0].payload as { date: string }).date) : '')} />
                    <Legend />
                    <Bar dataKey="hospital" name="Hospital" stackId="a" fill="#0e9384" />
                    <Bar dataKey="doctor" name="Doctor fees" stackId="a" fill="#99f6e0" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="font-bold">By service</h2>
              <div className="mt-3 space-y-2.5">
                {d.byService.map((s) => (
                  <div key={s.name}>
                    <div className="flex justify-between text-sm">
                      <span>{s.name}</span>
                      <b>{lkr(s.amount)}</b>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${(s.amount / Math.max(1, d.byService[0].amount)) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="mt-4 overflow-x-auto">
            <div className="px-5 pt-5 pb-2 font-bold">Per doctor</div>
            <table className="table-base">
              <thead>
                <tr>
                  <th>Doctor</th>
                  <th>Specialty</th>
                  <th>Patients</th>
                  <th>Collected</th>
                  <th>Doctor fee</th>
                  <th>Centre fee</th>
                  <th>Payout</th>
                </tr>
              </thead>
              <tbody>
                {d.byDoctor.map((r) => (
                  <tr key={r.name}>
                    <td className="font-medium">{r.name}</td>
                    <td>{r.specialty}</td>
                    <td>{r.patients}</td>
                    <td className="font-semibold">{lkr(r.collected)}</td>
                    <td>{lkr(r.doctorFee)}</td>
                    <td>{lkr(r.hospitalFee)}</td>
                    <td>
                      <Badge tone={r.settlement === 'SETTLED' ? 'green' : r.settlement === 'PENDING' ? 'amber' : 'gray'}>{r.settlement.toLowerCase()}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
            <Card className="overflow-x-auto p-5">
              <h2 className="flex items-center gap-2 font-bold">
                <TrendingUp className="size-4" /> Peak times
              </h2>
              <p className="text-xs text-subtle">Bookings made + OPD arrivals, by day and hour</p>
              <table className="mt-3 text-[11px]">
                <thead>
                  <tr>
                    <th />
                    {Array.from({ length: 16 }, (_, i) => i + 6).map((h) => (
                      <th key={h} className="px-0.5 pb-1 font-medium text-subtle">
                        {h12(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.heatmap.map((row, wd) => (
                    <tr key={wd}>
                      <td className="pr-2 font-medium text-subtle">{DAYS[wd]}</td>
                      {row.slice(6, 22).map((v, i) => (
                        <td key={i} className="p-0.5">
                          <div title={`${v}`} className="h-6 w-8 rounded" style={{ background: v ? `rgba(14,147,132,${0.1 + (v / maxHeat) * 0.9})` : '#f2f4f7' }} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card className="p-5">
              <h2 className="font-bold">Booking channels</h2>
              <div className="mt-3 space-y-2 text-sm">
                {Object.entries(d.channels)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span>{{ WEB: 'Web', CHATBOT: 'AI chatbot', VOICE: 'Voice', PHONE: 'Phone call', WALK_IN: 'Walk-in' }[k] ?? k}</span>
                      <b>{v.toLocaleString()}</b>
                    </div>
                  ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
