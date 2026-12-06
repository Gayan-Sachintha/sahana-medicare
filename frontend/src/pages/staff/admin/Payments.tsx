import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, CreditCard, RotateCcw, Search, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader, Select, Stat, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateMed, dateTime, lkr, todayLocal } from '../../../lib/format';
import type { PaymentRow } from '../../../lib/payments';

type R = {
  total: number; sum: number; cash: number; card: number; refunded: number; items: PaymentRow[]; refundRequests: PaymentRow[];
  dayCloses: { cashier: string; date: string; cashCounted: number; systemCash: number; difference: number; note: string | null }[];
};

export default function Payments() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [from, setFrom] = useState(todayLocal());
  const [to, setTo] = useState(todayLocal());
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const params = new URLSearchParams({ from, to, ...(status ? { status } : {}), ...(query ? { q: query } : {}) });
  const d = useQuery({ queryKey: ['payments', params.toString()], queryFn: () => api<R>(`/admin/payments?${params}`) });
  const decide = useMutation({
    mutationFn: (x: { id: number; approve: boolean }) => api(`/admin/payments/${x.id}/refund`, { body: { approve: x.approve } }),
    onSuccess: (_r, x) => {
      void qc.invalidateQueries({ queryKey: ['payments'] });
      show(x.approve ? 'Refund approved' : 'Refund rejected; payment stays paid');
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  return (
    <div>
      <PageHeader title="Payments" subtitle="Every receipt is numbered by the system and can never be deleted. Refunds need your approval." />
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <Input type="date" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="pb-2.5 text-subtle">to</span>
        <Input type="date" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="PAID">Paid</option>
          <option value="REFUND_REQUESTED">Refund requested</option>
          <option value="REFUNDED">Refunded</option>
        </Select>
        <form
          className="relative min-w-60 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input className="pl-9" placeholder="Receipt, booking ref or patient" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
      </Card>
      {d.isLoading || !d.data ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Collected" value={lkr(d.data.sum)} sub={`${d.data.total} receipts`} icon={<Wallet className="size-5" />} />
            <Stat label="Cash" value={lkr(d.data.cash)} icon={<Banknote className="size-5" />} tone="sky" />
            <Stat label="Card" value={lkr(d.data.card)} icon={<CreditCard className="size-5" />} tone="violet" />
            <Stat label="Refunded" value={lkr(d.data.refunded)} icon={<RotateCcw className="size-5" />} tone="red" />
          </div>

          {d.data.refundRequests.length > 0 && (
            <Card className="mt-6 border-amber-200 p-5">
              <h2 className="font-bold">Refund requests waiting for you</h2>
              <div className="mt-3 space-y-2">
                {d.data.refundRequests.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <b>{p.receiptNo}</b> · {p.patientName} · {p.forText} · <b>{lkr(p.amount)}</b>
                      <div className="text-xs text-amber-800">
                        Reason: {p.refundReason} · asked by {p.refundRequestedBy?.fullName} {p.settlementId ? '· already paid out to doctor' : ''}
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => decide.mutate({ id: p.id, approve: false })}>
                      <X className="size-4" /> Reject
                    </Button>
                    <Button size="sm" onClick={() => decide.mutate({ id: p.id, approve: true })}>
                      <Check className="size-4" /> Approve refund
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="mt-6 overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Time</th>
                  <th>Patient</th>
                  <th>For</th>
                  <th>Amount</th>
                  <th>Split</th>
                  <th>Method</th>
                  <th>Cashier</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {d.data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs">{p.receiptNo}</td>
                    <td className="whitespace-nowrap text-subtle">{dateTime(p.paidAt)}</td>
                    <td>{p.patientName}</td>
                    <td className="text-xs">{p.forText}</td>
                    <td className="font-semibold">{lkr(p.amount)}</td>
                    <td className="text-xs text-subtle">
                      Dr {lkr(p.doctorFee)} · Hosp {lkr(p.hospitalFee)}
                    </td>
                    <td>{p.method.toLowerCase()}</td>
                    <td className="text-xs">{p.collectedBy?.fullName}</td>
                    <td>
                      <Badge tone={statusTone(p.status)}>{p.status.replace('_', ' ').toLowerCase()}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.data.items.length === 0 && <Empty>No payments in this period.</Empty>}
          </Card>

          {d.data.dayCloses.length > 0 && (
            <Card className="mt-6 p-5">
              <h2 className="font-bold">Cashier day close</h2>
              <table className="table-base mt-3">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Cashier</th>
                    <th>System cash</th>
                    <th>Counted</th>
                    <th>Difference</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {d.data.dayCloses.map((c, i) => (
                    <tr key={i}>
                      <td>{dateMed(c.date)}</td>
                      <td>{c.cashier}</td>
                      <td>{lkr(c.systemCash)}</td>
                      <td>{lkr(c.cashCounted)}</td>
                      <td className={c.difference !== 0 ? 'font-bold text-red-600' : 'text-emerald-700'}>{c.difference === 0 ? 'Balanced' : lkr(c.difference)}</td>
                      <td className="text-xs text-subtle">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
