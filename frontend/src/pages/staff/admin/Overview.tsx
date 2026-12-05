import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, CalendarCheck, Headphones, MessageSquareWarning, Sparkles, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Badge, Button, Card, Loading, PageHeader, Stat, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api } from '../../../lib/api';
import { dateLong, time12 } from '../../../lib/format';
import type { Appointment } from '../../../lib/types';
import { PhoneBooking } from '../Appointments';

type O = {
  today: string;
  cards: { appointmentsToday: number; appointmentsLastWeek: number; opdWaiting: number; opdCounters: number; predictedAvgWait: number | null; doctorsOnDuty: number; doctorsOnLeave: number };
  appointments: Appointment[];
  byChannel: Record<string, number>;
  actions: { leaveRequests: string[]; smsFailed: number; chatHandovers: number };
  opd: { department: string; sessionId: number; nowServing: string[]; waiting: number; waitMins: number; modelVersion: string | null }[];
};
const COLORS = ['#0e9384', '#2ed3b7', '#7a5af8', '#f79009', '#0ba5ec'];
const CH: Record<string, string> = { WEB: 'Web', CHATBOT: 'AI chatbot', VOICE: 'Voice', PHONE: 'Phone call', WALK_IN: 'Walk-in' };

export default function Overview() {
  const q = useQuery({ queryKey: ['overview'], queryFn: () => api<O>('/admin/overview'), refetchInterval: 30_000 });
  const [booking, setBooking] = useState(false);
  const { toast, show, clear } = useToast();
  if (q.isLoading || !q.data) return <Loading />;
  const d = q.data;
  const diff = d.cards.appointmentsToday - d.cards.appointmentsLastWeek;
  const channels = Object.entries(d.byChannel).map(([k, v]) => ({ name: CH[k] ?? k, value: v }));
  const totalCh = channels.reduce((n, c) => n + c.value, 0);

  return (
    <div>
      <PageHeader
        title="Good day, admin"
        subtitle={`${dateLong(d.today)} · here is what is happening today`}
        actions={
          <Button onClick={() => setBooking(true)}>
            <CalendarCheck className="size-4" /> New booking
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Appointments today" value={d.cards.appointmentsToday} sub={`${diff >= 0 ? '+' : ''}${diff} vs same day last week`} icon={<CalendarCheck className="size-5" />} />
        <Stat label="OPD patients waiting" value={d.cards.opdWaiting} sub={`${d.cards.opdCounters} doctor(s) on duty in OPD`} icon={<Activity className="size-5" />} tone="sky" />
        <Stat label="Predicted OPD wait" value={d.cards.predictedAvgWait != null ? `~${d.cards.predictedAvgWait} min` : '-'} sub="for a new walk-in (ML)" icon={<Sparkles className="size-5" />} tone="violet" />
        <Stat label="Doctors on duty" value={d.cards.doctorsOnDuty} sub={`${d.cards.doctorsOnLeave} on leave today`} icon={<Stethoscope className="size-5" />} tone="amber" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-x-auto">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <h2 className="font-bold">Today's appointments</h2>
            <Link to="/staff/appointments" className="text-sm font-semibold text-brand-700">
              View all
            </Link>
          </div>
          <table className="table-base">
            <thead>
              <tr>
                <th>No</th>
                <th>Patient</th>
                <th>Doctor</th>
                <th>Time</th>
                <th>Channel</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {d.appointments.map((a) => (
                <tr key={a.id}>
                  <td className="font-bold">{a.appointmentNo != null ? `#${a.appointmentNo}` : '-'}</td>
                  <td>{a.patient.fullName}</td>
                  <td>{a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : a.service?.name}</td>
                  <td>{time12(a.time)}</td>
                  <td className="text-subtle">{CH[a.bookingChannel] ?? a.bookingChannel}</td>
                  <td>
                    <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div className="space-y-4">
          <Card className="bg-brand-950 p-5 text-white">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">OPD live</h2>
              <Link to="/staff/opd" className="text-xs font-semibold text-brand-200 underline">
                Open queue
              </Link>
            </div>
            {d.opd.length === 0 && <p className="mt-3 text-sm text-brand-200">No OPD session open right now.</p>}
            {d.opd.map((o) => (
              <div key={o.sessionId} className="mt-3 rounded-xl bg-white/5 p-3">
                <div className="text-xs text-brand-300">{o.department}</div>
                <div className="mt-1 flex items-end justify-between">
                  <div>
                    <div className="text-2xl font-extrabold">{o.nowServing[0] ?? '-'}</div>
                    <div className="text-xs text-brand-200">now serving</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold">{o.waiting} waiting</div>
                    <div className="text-xs text-brand-200">~{o.waitMins} min · {o.modelVersion ? `ML ${o.modelVersion}` : 'formula'}</div>
                  </div>
                </div>
              </div>
            ))}
          </Card>

          <Card className="p-5">
            <h2 className="font-bold">Bookings by channel (today)</h2>
            {totalCh === 0 ? (
              <p className="mt-3 text-sm text-subtle">No bookings made today yet.</p>
            ) : (
              <div className="mt-2 flex items-center gap-4">
                <div className="size-32">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={channels} dataKey="value" innerRadius={36} outerRadius={60} paddingAngle={2}>
                        {channels.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 space-y-1.5 text-sm">
                  {channels.map((c, i) => (
                    <div key={c.name} className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                        {c.name}
                      </span>
                      <b>{Math.round((c.value / totalCh) * 100)}%</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="font-bold">Needs your attention</h2>
            <div className="mt-3 space-y-2 text-sm">
              <Link to="/staff/leaves" className="flex items-center gap-3 rounded-xl bg-amber-50 px-3 py-2 text-amber-800">
                <AlertTriangle className="size-4" /> {d.actions.leaveRequests.length} leave request(s) waiting
              </Link>
              <Link to="/staff/notifications" className="flex items-center gap-3 rounded-xl bg-red-50 px-3 py-2 text-red-800">
                <MessageSquareWarning className="size-4" /> {d.actions.smsFailed} SMS failed (48h)
              </Link>
              <Link to="/staff/chatbot" className="flex items-center gap-3 rounded-xl bg-sky-50 px-3 py-2 text-sky-800">
                <Headphones className="size-4" /> {d.actions.chatHandovers} chats handed to staff (7 days)
              </Link>
            </div>
          </Card>
        </div>
      </div>
      <PhoneBooking open={booking} onClose={() => setBooking(false)} onDone={(a) => { setBooking(false); show(`Booked ${a.referenceNo}`); void q.refetch(); }} />
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
