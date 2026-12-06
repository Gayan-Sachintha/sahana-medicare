import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, Clock, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext';
import { Badge, Card, Empty, Loading, PageHeader, Stat, statusTone } from '../../../components/ui';
import { api } from '../../../lib/api';
import { dateLong, dateMed, time12 } from '../../../lib/format';
import type { Appointment } from '../../../lib/types';

type T = {
  date: string;
  sessions: { id: number; startTime: string; endTime: string; roomNo: string; status: string; currentNo: number; maxPatients: number; patients: Appointment[] }[];
  upcoming: { id: number; date: string; startTime: string; roomNo: string; booked: number; maxPatients: number }[];
};

export default function Today() {
  const { staff } = useAuth();
  const q = useQuery({ queryKey: ['doc-today'], queryFn: () => api<T>('/doctor/today'), refetchInterval: 30_000 });
  if (!q.data) return <Loading />;
  const d = q.data;
  const all = d.sessions.flatMap((s) => s.patients);
  return (
    <div>
      <PageHeader title={`Good day, ${staff?.doctor ? `${staff.doctor.title} ${staff.doctor.fullName}` : staff?.fullName}`} subtitle={dateLong(d.date)} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Patients today" value={all.length} icon={<Users className="size-5" />} />
        <Stat label="Checked in" value={all.filter((a) => a.status === 'CHECKED_IN').length} sub="waiting outside" tone="violet" />
        <Stat label="Seen" value={all.filter((a) => a.status === 'COMPLETED').length} tone="sky" />
      </div>
      <h2 className="mt-8 mb-3 font-bold">Today's sessions</h2>
      {d.sessions.length === 0 && (
        <Card>
          <Empty>No channeling session today.</Empty>
        </Card>
      )}
      <div className="space-y-3">
        {d.sessions.map((s) => (
          <Link key={s.id} to={`/staff/doctor/session/${s.id}`}>
            <Card className="flex flex-wrap items-center gap-4 p-5 transition hover:border-brand-300 hover:shadow-sm">
              <div className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Clock className="size-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-lg font-bold">
                  {time12(s.startTime)} - {time12(s.endTime)}
                </div>
                <div className="flex items-center gap-3 text-sm text-subtle">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" /> Room {s.roomNo}
                  </span>
                  <span>
                    {s.patients.length} / {s.maxPatients} booked
                  </span>
                  {s.currentNo > 0 && <span className="font-semibold text-brand-700">Now No. {s.currentNo}</span>}
                </div>
              </div>
              <Badge tone={s.status === 'ONGOING' ? 'amber' : s.status === 'COMPLETED' ? 'green' : s.status === 'CANCELLED' ? 'red' : 'blue'}>{s.status.toLowerCase()}</Badge>
              <ChevronRight className="size-5 text-subtle" />
            </Card>
          </Link>
        ))}
      </div>
      {all.length > 0 && (
        <Card className="mt-4 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>No</th>
                <th>Patient</th>
                <th>Time</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {all.map((a) => (
                <tr key={a.id}>
                  <td className="font-bold">#{a.appointmentNo}</td>
                  <td>
                    <Link className="font-medium hover:text-brand-700" to={`/staff/doctor/patient/${a.patient.id}`}>
                      {a.patient.fullName}
                    </Link>
                  </td>
                  <td>{time12(a.time)}</td>
                  <td>
                    <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <h2 className="mt-8 mb-3 font-bold">Next 7 days</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {d.upcoming.map((u) => (
          <Link key={u.id} to={`/staff/doctor/session/${u.id}`}>
            <Card className="p-4 hover:border-brand-300">
              <div className="flex items-center gap-2 font-semibold">
                <CalendarDays className="size-4 text-brand-700" /> {dateMed(u.date)} · {time12(u.startTime)}
              </div>
              <div className="mt-1 text-sm text-subtle">
                Room {u.roomNo} · {u.booked}/{u.maxPatients} booked
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
