import { useQuery } from '@tanstack/react-query';
import { Clock, Wallet } from 'lucide-react';
import { Badge, Card, Empty, Loading, PageHeader, Stat } from '../../../components/ui';
import { api } from '../../../lib/api';
import { dateMed, dateTime, lkr } from '../../../lib/format';

type R = { pendingAmount: number; pendingPatients: number; thisMonthAmount: number; thisMonthPatients: number; settlements: { id: number; periodFrom: string; periodTo: string; patientCount: number; totalDoctorFee: number; status: string; paidAt: string | null }[] };

export default function MyPayouts() {
  const q = useQuery({ queryKey: ['doc-payouts'], queryFn: () => api<R>('/doctor/payouts') });
  if (!q.data) return <Loading />;
  const d = q.data;
  return (
    <div>
      <PageHeader title="My payouts" subtitle="Your share of channeling fees from paid visits. Only you and the admin can see this." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat label="Not yet paid out" value={lkr(d.pendingAmount)} sub={`${d.pendingPatients} paid visits`} icon={<Clock className="size-5" />} tone="amber" />
        <Stat label="Earned this month" value={lkr(d.thisMonthAmount)} sub={`${d.thisMonthPatients} paid visits`} icon={<Wallet className="size-5" />} />
      </div>
      <Card className="mt-6 overflow-x-auto">
        <div className="px-5 pt-5 pb-2 font-bold">Payout history</div>
        <table className="table-base">
          <thead>
            <tr>
              <th>Period</th>
              <th>Patients</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Paid on</th>
            </tr>
          </thead>
          <tbody>
            {d.settlements.map((s) => (
              <tr key={s.id}>
                <td>
                  {dateMed(s.periodFrom)} - {dateMed(s.periodTo)}
                </td>
                <td>{s.patientCount}</td>
                <td className="font-semibold">{lkr(s.totalDoctorFee)}</td>
                <td>
                  <Badge tone={s.status === 'PAID' ? 'green' : 'amber'}>{s.status.toLowerCase()}</Badge>
                </td>
                <td className="text-subtle">{s.paidAt ? dateTime(s.paidAt) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.settlements.length === 0 && <Empty>No payouts yet.</Empty>}
      </Card>
    </div>
  );
}
