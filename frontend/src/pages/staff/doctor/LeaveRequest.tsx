import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Textarea, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateMed, todayLocal } from '../../../lib/format';

type L = { id: number; fromDate: string; toDate: string; reason: string; status: string; createdAt: string; approvedBy: { fullName: string } | null };

export default function LeaveRequest() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [f, setF] = useState({ fromDate: todayLocal(), toDate: todayLocal(), reason: '' });
  const list = useQuery({ queryKey: ['my-leaves'], queryFn: () => api<L[]>('/doctor/leaves') });
  const send = useMutation({
    mutationFn: () => api<{ affectedBookings: number }>('/doctor/leaves', { body: f }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['my-leaves'] });
      setF({ ...f, reason: '' });
      show(`Request sent to the admin. ${r.affectedBookings} booking(s) will be cancelled if approved.`);
    },
  });
  const del = useMutation({ mutationFn: (id: number) => api(`/doctor/leaves/${id}`, { method: 'DELETE' }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-leaves'] }) });
  return (
    <div>
      <PageHeader title="Leave request" subtitle="The admin approves leave. When approved, your sessions in those days are cancelled and patients get an SMS." />
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <Card className="self-start p-5">
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                <Input type="date" min={todayLocal()} value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value, toDate: e.target.value > f.toDate ? e.target.value : f.toDate })} />
              </Field>
              <Field label="To">
                <Input type="date" min={f.fromDate} value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} />
              </Field>
            </div>
            <Field label="Reason">
              <Textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className="min-h-20" />
            </Field>
            {send.error && <p className="text-sm text-red-600">{errMsg(send.error)}</p>}
            <Button disabled={f.reason.trim().length < 3} loading={send.isPending} onClick={() => send.mutate()}>
              Send request
            </Button>
          </div>
        </Card>
        <Card className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Dates</th>
                <th>Reason</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data?.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">
                    {dateMed(l.fromDate)}
                    {l.toDate !== l.fromDate && ` - ${dateMed(l.toDate)}`}
                  </td>
                  <td>{l.reason}</td>
                  <td>
                    <Badge tone={statusTone(l.status)}>{l.status.toLowerCase()}</Badge>
                    {l.approvedBy && <div className="mt-0.5 text-xs text-subtle">by {l.approvedBy.fullName}</div>}
                  </td>
                  <td>
                    {l.status === 'PENDING' && (
                      <button title="Withdraw" className="text-subtle hover:text-red-600" onClick={() => del.mutate(l.id)}>
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.data?.length === 0 && <Empty>No leave requests yet.</Empty>}
        </Card>
      </div>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
