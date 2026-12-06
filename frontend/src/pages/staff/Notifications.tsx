import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, MessageSquare, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Loading, PageHeader, Select, Stat, Toast, statusTone } from '../../components/ui';
import { useToast } from '../../components/useToast';
import { api, errMsg } from '../../lib/api';
import { dateTime } from '../../lib/format';

type N = { id: number; channel: 'SMS' | 'EMAIL'; type: string; language: string; recipient: string; subject: string | null; message: string; status: string; error: string | null; attempts: number; createdAt: string; patient: { fullName: string } | null };

export default function Notifications() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [f, setF] = useState({ status: '', type: '', channel: '' });
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const q = useQuery({ queryKey: ['notifications', params.toString()], queryFn: () => api<{ total: number; items: N[]; last24h: Record<string, number> }>(`/staff/notifications?${params}`), refetchInterval: 30_000 });
  const retry = useMutation({
    mutationFn: (id: number) => api(`/staff/notifications/${id}/retry`, { body: {} }),
    onSuccess: () => {
      show('Sent again');
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  const l = q.data?.last24h ?? {};
  const pages = Math.ceil((q.data?.total ?? 0) / 50);
  return (
    <div>
      <PageHeader title="Notifications" subtitle="SMS and email sent to patients: confirmations, reminders, cancellations, queue alerts and closures." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Sent (24h)" value={l.SENT ?? 0} />
        <Stat label="Failed (24h)" value={l.FAILED ?? 0} tone="red" />
        <Stat label="Pending (24h)" value={l.PENDING ?? 0} tone="amber" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['status', ['SENT', 'FAILED', 'PENDING']],
            ['type', ['CONFIRM', 'REMINDER', 'CANCEL', 'QUEUE_ALERT', 'CLOSURE']],
            ['channel', ['SMS', 'EMAIL']],
          ] as const
        ).map(([k, opts]) => (
          <Select key={k} className="w-auto" value={f[k]} onChange={(e) => { setPage(1); setF({ ...f, [k]: e.target.value }); }}>
            <option value="">Any {k}</option>
            {opts.map((o) => (
              <option key={o} value={o}>
                {o.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </Select>
        ))}
      </div>
      <Card className="overflow-x-auto">
        {q.isLoading ? (
          <Loading />
        ) : (
          <table className="table-base">
            <thead>
              <tr>
                <th>When</th>
                <th>To</th>
                <th>Type</th>
                <th>Message</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data?.items.map((n) => (
                <tr key={n.id}>
                  <td className="whitespace-nowrap text-subtle">{dateTime(n.createdAt)}</td>
                  <td>
                    <div className="flex items-center gap-1.5 font-medium">
                      {n.channel === 'SMS' ? <MessageSquare className="size-3.5" /> : <Mail className="size-3.5" />} {n.patient?.fullName ?? n.recipient}
                    </div>
                    <div className="text-xs text-subtle">{n.recipient}</div>
                  </td>
                  <td>
                    <Badge tone="brand">{n.type.replace('_', ' ').toLowerCase()}</Badge>
                    <div className="mt-1 text-xs text-subtle uppercase">{n.language}</div>
                  </td>
                  <td className="max-w-md">
                    <p className="line-clamp-2 text-xs text-muted">{n.message}</p>
                    {n.error && <p className="mt-1 text-xs text-red-600">{n.error}</p>}
                  </td>
                  <td>
                    <Badge tone={statusTone(n.status)}>{n.status.toLowerCase()}</Badge>
                  </td>
                  <td>
                    {n.status === 'FAILED' && (
                      <Button size="sm" variant="secondary" onClick={() => retry.mutate(n.id)}>
                        <RotateCw className="size-3.5" /> Retry
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {q.data?.items.length === 0 && <Empty />}
      </Card>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
