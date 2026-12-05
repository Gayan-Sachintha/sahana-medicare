import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, HandCoins } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateMed, lkr, todayLocal } from '../../../lib/format';

type R = {
  from: string; to: string;
  pending: { doctorId: number; name: string; specialty: string; patients: number; collected: number; doctorFee: number }[];
  settlements: { id: number; doctorName: string; periodFrom: string; periodTo: string; patientCount: number; totalDoctorFee: number; status: string; paidAt: string | null; approvedBy: { fullName: string } | null }[];
};

export default function Payouts() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const today = todayLocal();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const d = useQuery({ queryKey: ['payouts', from, to], queryFn: () => api<R>(`/admin/payouts?from=${from}&to=${to}`) });
  const create = useMutation({
    mutationFn: (doctorId: number) => api('/admin/payouts', { body: { doctorId, from, to } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['payouts'] });
      show('Payout created. Those payments are now locked to it and cannot be paid twice.');
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  const paid = useMutation({
    mutationFn: (id: number) => api(`/admin/payouts/${id}/paid`, { body: {} }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['payouts'] });
      show('Marked as paid');
    },
  });
  return (
    <div>
      <PageHeader
        title="Doctor payouts"
        subtitle="Doctor fees from paid channeling visits. Each payment can be in one payout only."
        actions={
          <>
            <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        }
      />
      {d.isLoading || !d.data ? (
        <Loading />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <div className="px-5 pt-5 pb-2 font-bold">Not yet paid out · {dateMed(d.data.from)} to {dateMed(d.data.to)}</div>
            <table className="table-base">
              <thead>
                <tr>
                  <th>Doctor</th>
                  <th>Specialty</th>
                  <th>Patients</th>
                  <th>Collected</th>
                  <th>Doctor fee to pay</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.data.pending.map((r) => (
                  <tr key={r.doctorId}>
                    <td className="font-medium">{r.name}</td>
                    <td>{r.specialty}</td>
                    <td>{r.patients}</td>
                    <td>{lkr(r.collected)}</td>
                    <td className="font-bold text-brand-700">{lkr(r.doctorFee)}</td>
                    <td className="text-right">
                      <Button size="sm" loading={create.isPending && create.variables === r.doctorId} onClick={() => window.confirm(`Create payout of ${lkr(r.doctorFee)} for ${r.name}?`) && create.mutate(r.doctorId)}>
                        <HandCoins className="size-4" /> Create payout
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.data.pending.length === 0 && <Empty>All doctor fees in this period are already in a payout.</Empty>}
          </Card>
          <Card className="mt-6 overflow-x-auto">
            <div className="px-5 pt-5 pb-2 font-bold">Payouts</div>
            <table className="table-base">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Doctor</th>
                  <th>Period</th>
                  <th>Patients</th>
                  <th>Amount</th>
                  <th>Approved by</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.data.settlements.map((s) => (
                  <tr key={s.id}>
                    <td className="text-subtle">{s.id}</td>
                    <td className="font-medium">{s.doctorName}</td>
                    <td className="text-xs">
                      {dateMed(s.periodFrom)} - {dateMed(s.periodTo)}
                    </td>
                    <td>{s.patientCount}</td>
                    <td className="font-semibold">{lkr(s.totalDoctorFee)}</td>
                    <td className="text-xs">{s.approvedBy?.fullName}</td>
                    <td>
                      <Badge tone={s.status === 'PAID' ? 'green' : 'amber'}>{s.status.toLowerCase()}</Badge>
                    </td>
                    <td className="text-right">
                      {s.status !== 'PAID' && (
                        <Button size="sm" variant="secondary" onClick={() => paid.mutate(s.id)}>
                          <CheckCircle2 className="size-4" /> Mark paid
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
