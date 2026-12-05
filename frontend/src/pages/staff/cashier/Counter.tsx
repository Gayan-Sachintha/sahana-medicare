import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CreditCard, Lock, Printer, RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../../auth/AuthContext';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Stat, Tabs, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { useInfo } from '../../../layouts/PublicLayout';
import { api, errMsg } from '../../../lib/api';
import { clock, dateLong, dateTime, lkr, time12 } from '../../../lib/format';
import type { PaymentRow } from '../../../lib/payments';
import type { Appointment } from '../../../lib/types';

type MyDay = { date: string; total: number; cash: number; card: number; count: number; receipts: PaymentRow[]; dayClose: { cashCounted: number; systemCash: number; difference: number } | null };
type OpdUnpaid = { id: number; token: string; patient: { fullName: string; phone: string }; status: string; amount: number };

export default function Counter() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'bookings' | 'opd'>('bookings');
  const [receipt, setReceipt] = useState<PaymentRow | null>(null);
  const [refund, setRefund] = useState<PaymentRow | null>(null);
  const [closing, setClosing] = useState(false);
  const found = useQuery({ queryKey: ['lookup', query], queryFn: () => api<Appointment[]>(`/cashier/lookup?q=${encodeURIComponent(query)}`), enabled: query.length >= 2 });
  const opd = useQuery({ queryKey: ['opd-unpaid'], queryFn: () => api<OpdUnpaid[]>('/cashier/opd-unpaid'), enabled: tab === 'opd', refetchInterval: 20_000 });
  const day = useQuery({ queryKey: ['my-day'], queryFn: () => api<MyDay>('/cashier/my-day'), refetchInterval: 60_000 });
  const pay = useMutation({
    mutationFn: (b: { appointmentId?: number; queueEntryId?: number; method: 'CASH' | 'CARD' }) => api<PaymentRow>('/cashier/payments', { body: b }),
    onSuccess: (p) => {
      setReceipt(p);
      void qc.invalidateQueries({ queryKey: ['lookup'] });
      void qc.invalidateQueries({ queryKey: ['opd-unpaid'] });
      void qc.invalidateQueries({ queryKey: ['my-day'] });
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  const d = day.data;

  return (
    <div>
      <PageHeader title="Counter & receipts" subtitle="Find the booking, take cash or card, print the receipt. Amounts come from the booking and cannot be changed here." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="My collections today" value={lkr(d?.total)} sub={`${d?.count ?? 0} receipts`} />
        <Stat label="Cash" value={lkr(d?.cash)} icon={<Banknote className="size-5" />} tone="sky" />
        <Stat label="Card" value={lkr(d?.card)} icon={<CreditCard className="size-5" />} tone="violet" />
        <Card className="flex flex-col justify-between p-5">
          <div className="text-sm text-subtle">Close my day</div>
          {d?.dayClose ? (
            <div className="mt-2 text-sm">
              Closed · counted {lkr(d.dayClose.cashCounted)} · <span className={d.dayClose.difference ? 'font-bold text-red-600' : 'text-emerald-700'}>{d.dayClose.difference ? `difference ${lkr(d.dayClose.difference)}` : 'balanced'}</span>
            </div>
          ) : (
            <Button className="mt-2" variant="dark" onClick={() => setClosing(true)}>
              <Lock className="size-4" /> Count cash & close
            </Button>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[1fr_440px]">
        <Card className="p-5">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'bookings', label: 'Channeling & services' }, { value: 'opd', label: 'OPD tokens' }]} />
          {tab === 'bookings' ? (
            <>
              <form
                className="relative mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  setQuery(q.trim());
                }}
              >
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
                <Input autoFocus className="h-12 pl-9 text-base" placeholder="Booking ref (SM000123), phone or NIC" value={q} onChange={(e) => setQ(e.target.value)} />
              </form>
              <div className="mt-4 space-y-3">
                {query && found.data?.length === 0 && <Empty>No booking found for “{query}”.</Empty>}
                {found.data?.map((a) => (
                  <div key={a.id} className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-bold">{a.patient.fullName}</div>
                        <div className="text-sm text-subtle">
                          {a.referenceNo} · {a.patient.phone}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
                        <Badge tone={statusTone(a.paymentStatus)}>{a.paymentStatus.toLowerCase()}</Badge>
                      </div>
                    </div>
                    <div className="mt-2 text-sm">
                      {a.doctor ? `${a.doctor.title} ${a.doctor.fullName} · No. ${a.appointmentNo}` : a.service?.name} · {dateLong(a.date)} {time12(a.time)}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <div className="text-xl font-extrabold">{lkr(a.price)}</div>
                      {a.paymentStatus === 'PAID' ? (
                        <span className="text-sm font-semibold text-emerald-700">Already paid</span>
                      ) : (
                        <div className="flex gap-2">
                          <Button variant="secondary" loading={pay.isPending} onClick={() => pay.mutate({ appointmentId: a.id, method: 'CARD' })}>
                            <CreditCard className="size-4" /> Card
                          </Button>
                          <Button loading={pay.isPending} onClick={() => pay.mutate({ appointmentId: a.id, method: 'CASH' })}>
                            <Banknote className="size-4" /> Cash
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-4 divide-y divide-line">
              {opd.data?.length === 0 && <Empty>All OPD tokens are paid.</Empty>}
              {opd.data?.map((e) => (
                <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <span className="mr-2 text-lg font-extrabold">{e.token}</span>
                    <span className="font-medium">{e.patient.fullName}</span>
                    <span className="ml-2 text-xs text-subtle">{e.status.toLowerCase().replace('_', ' ')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <b className="mr-2">{lkr(e.amount)}</b>
                    <Button size="sm" variant="secondary" onClick={() => pay.mutate({ queueEntryId: e.id, method: 'CARD' })}>
                      Card
                    </Button>
                    <Button size="sm" onClick={() => pay.mutate({ queueEntryId: e.id, method: 'CASH' })}>
                      Cash
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 pt-5 pb-2 font-bold">My receipts today</div>
          <div className="max-h-[560px] divide-y divide-line overflow-y-auto">
            {d?.receipts.length === 0 && <Empty>No receipts yet.</Empty>}
            {d?.receipts.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs text-subtle">
                    {p.receiptNo} · {clock(p.paidAt)}
                  </div>
                  <div className="truncate font-medium">{p.patientName}</div>
                  <div className="truncate text-xs text-subtle">{p.forText}</div>
                </div>
                <div className="text-right">
                  <div className="font-bold">{lkr(p.amount)}</div>
                  <Badge tone={statusTone(p.status)}>{p.status === 'PAID' ? p.method.toLowerCase() : p.status.replace('_', ' ').toLowerCase()}</Badge>
                </div>
                <div className="flex flex-col gap-1">
                  <button title="Print" className="rounded-lg p-1.5 text-subtle hover:bg-gray-100" onClick={() => setReceipt(p)}>
                    <Printer className="size-4" />
                  </button>
                  {p.status === 'PAID' && (
                    <button title="Request refund" className="rounded-lg p-1.5 text-subtle hover:bg-gray-100" onClick={() => setRefund(p)}>
                      <RotateCcw className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <ReceiptModal p={receipt} onClose={() => setReceipt(null)} />
      <RefundModal p={refund} onClose={() => setRefund(null)} onDone={() => { setRefund(null); show('Refund requested. The admin must approve it.'); void qc.invalidateQueries({ queryKey: ['my-day'] }); }} />
      <CloseDay open={closing} expected={d?.cash ?? 0} onClose={() => setClosing(false)} onDone={(m) => { setClosing(false); show(m); void qc.invalidateQueries({ queryKey: ['my-day'] }); }} />
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

function ReceiptModal({ p, onClose }: { p: PaymentRow | null; onClose: () => void }) {
  const info = useInfo().data;
  const { staff } = useAuth();
  if (!p) return null;
  return (
    <Modal open onClose={onClose} title="Receipt">
      <div id="receipt" className="mx-auto max-w-xs font-mono text-sm">
        <div className="text-center">
          <div className="text-base font-bold">{info?.hospitalName ?? 'Sahana Hospital'}</div>
          <div className="text-xs">{info?.hospitalAddress}</div>
          <div className="text-xs">{info?.hospitalPhone}</div>
        </div>
        <div className="my-3 border-t border-dashed border-gray-400" />
        <Row k="Receipt" v={p.receiptNo} />
        <Row k="Date" v={dateTime(p.paidAt)} />
        {p.referenceNo && <Row k="Booking" v={p.referenceNo} />}
        <Row k="Patient" v={p.patientName} />
        <div className="mt-2 text-xs">{p.forText}</div>
        <div className="my-3 border-t border-dashed border-gray-400" />
        <Row k="TOTAL" v={lkr(p.amount)} bold />
        <Row k="Paid by" v={p.method} />
        <Row k="Cashier" v={p.collectedBy?.fullName ?? staff?.fullName ?? ''} />
        {p.status !== 'PAID' && <div className="mt-2 text-center font-bold text-red-600">{p.status.replace('_', ' ')}</div>}
        <div className="my-3 border-t border-dashed border-gray-400" />
        <div className="text-center text-xs">Thank you. Get well soon.</div>
      </div>
      <Button className="no-print mt-5 w-full" onClick={() => window.print()}>
        <Printer className="size-4" /> Print
      </Button>
      <style>{`@media print { body * { visibility: hidden; } #receipt, #receipt * { visibility: visible; } #receipt { position: fixed; left: 0; top: 0; width: 72mm; } }`}</style>
    </Modal>
  );
}

const Row = ({ k, v, bold }: { k: string; v: string; bold?: boolean }) => (
  <div className={`flex justify-between gap-3 ${bold ? 'text-base font-bold' : ''}`}>
    <span>{k}</span>
    <span className="text-right">{v}</span>
  </div>
);

function RefundModal({ p, onClose, onDone }: { p: PaymentRow | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/cashier/payments/${p!.id}/refund-request`, { body: { reason } }), onSuccess: () => { setReason(''); onDone(); } });
  return (
    <Modal open={!!p} onClose={onClose} title={`Request refund · ${p?.receiptNo ?? ''}`}>
      <p className="text-sm text-muted">
        {p?.patientName} · {lkr(p?.amount)}. The money is only refunded after the admin approves. The receipt stays in the records.
      </p>
      <Field label="Reason" className="mt-4">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Doctor did not come" />
      </Field>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" disabled={reason.trim().length < 3} loading={m.isPending} onClick={() => m.mutate()}>
        Send to admin
      </Button>
    </Modal>
  );
}

function CloseDay({ open, expected, onClose, onDone }: { open: boolean; expected: number; onClose: () => void; onDone: (m: string) => void }) {
  const [cash, setCash] = useState('');
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () => api<{ difference: number }>('/cashier/close-day', { body: { cashCounted: Number(cash), note: note || undefined } }),
    onSuccess: (r) => onDone(r.difference === 0 ? 'Day closed. Cash is balanced.' : `Day closed with a difference of ${lkr(r.difference)}. The admin can see it.`),
  });
  return (
    <Modal open={open} onClose={onClose} title="Count cash and close my day">
      <p className="text-sm text-muted">Count the cash in your drawer and enter it. You can close once per day.</p>
      <Field label="Cash counted (LKR)" className="mt-4">
        <Input type="number" value={cash} onChange={(e) => setCash(e.target.value)} />
      </Field>
      {cash !== '' && Number(cash) !== expected && <p className="mt-2 text-sm text-amber-700">This does not match the system. A note helps the admin.</p>}
      <Field label="Note (optional)" className="mt-3">
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" disabled={cash === ''} loading={m.isPending} onClick={() => m.mutate()}>
        Close my day
      </Button>
    </Modal>
  );
}
