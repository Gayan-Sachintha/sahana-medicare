import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Loading, PageHeader, Tabs, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateMed } from '../../../lib/format';

type L = { id: number; fromDate: string; toDate: string; reason: string; status: string; createdAt: string; affectedBookings: number; doctor: { title: string; fullName: string; specialty: { nameEn: string } }; approvedBy: { fullName: string } | null };

export default function Leaves() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [status, setStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | ''>('PENDING');
  const q = useQuery({ queryKey: ['leaves', status], queryFn: () => api<L[]>(`/admin/leaves${status ? `?status=${status}` : ''}`) });
  const decide = useMutation({
    mutationFn: (x: { id: number; approve: boolean }) => api<{ cancelledBookings?: number }>(`/admin/leaves/${x.id}/decide`, { body: { approve: x.approve } }),
    onSuccess: (r, x) => {
      void qc.invalidateQueries({ queryKey: ['leaves'] });
      show(x.approve ? `Approved. ${r?.cancelledBookings ?? 0} booking(s) cancelled and patients told by SMS.` : 'Rejected');
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  return (
    <div>
      <PageHeader title="Leave requests" subtitle="When you approve, that doctor's sessions in those days are cancelled and every booked patient gets an SMS." />
      <Tabs className="mb-4" value={status} onChange={setStatus} items={[{ value: 'PENDING', label: 'Waiting' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: '', label: 'All' }]} />
      {q.isLoading ? (
        <Loading />
      ) : !q.data?.length ? (
        <Card>
          <Empty>No leave requests here.</Empty>
        </Card>
      ) : (
        <div className="space-y-3">
          {q.data.map((l) => (
            <Card key={l.id} className="flex flex-wrap items-center gap-4 p-5">
              <div className="min-w-0 flex-1">
                <div className="font-bold">
                  {l.doctor.title} {l.doctor.fullName} <span className="font-normal text-subtle">· {l.doctor.specialty.nameEn}</span>
                </div>
                <div className="mt-1 text-sm">
                  {dateMed(l.fromDate)} {l.toDate !== l.fromDate && `to ${dateMed(l.toDate)}`} · {l.reason}
                </div>
                <div className="mt-1 text-xs text-subtle">
                  {l.affectedBookings} active booking(s) in these days {l.approvedBy && `· decided by ${l.approvedBy.fullName}`}
                </div>
              </div>
              <Badge tone={statusTone(l.status)}>{l.status.toLowerCase()}</Badge>
              {l.status === 'PENDING' && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => decide.mutate({ id: l.id, approve: false })}>
                    <X className="size-4" /> Reject
                  </Button>
                  <Button size="sm" onClick={() => window.confirm(`Approve and cancel ${l.affectedBookings} booking(s)?`) && decide.mutate({ id: l.id, approve: true })}>
                    <Check className="size-4" /> Approve
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
