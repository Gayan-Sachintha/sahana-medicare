import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Moon, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateLong, time12, todayLocal } from '../../../lib/format';

type C = { id: number; closureDate: string; reason: string; closureType: 'FULL_DAY' | 'SPECIAL_HOURS'; openFrom: string | null; openTo: string | null; closesChanneling: boolean; closesOPD: boolean; closesOnlineBooking: boolean; isPoya: boolean; createdBy: { fullName: string } };
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export default function Calendar() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const now = new Date(`${todayLocal()}T12:00:00`);
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [pick, setPick] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['closures'], queryFn: () => api<C[]>('/admin/closures') });
  const byDate = useMemo(() => new Map((list.data ?? []).map((c) => [c.closureDate, c])), [list.data]);
  const del = useMutation({
    mutationFn: (id: number) => api(`/admin/closures/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['closures'] });
      show('Closure removed. Sessions for that day are back (cancelled bookings stay cancelled).');
    },
  });
  const first = new Date(ym.y, ym.m, 1).getDay();
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const today = todayLocal();
  const upcoming = (list.data ?? []).filter((c) => c.closureDate >= today);

  return (
    <div>
      <PageHeader title="Calendar & closures" subtitle="Close a day (Poya, holiday) or set special hours. Bookings on that day are cancelled and patients get an SMS." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <Button size="sm" variant="secondary" onClick={() => setYm(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }))}>
              <ChevronLeft className="size-4" />
            </Button>
            <h2 className="font-bold">{new Date(ym.y, ym.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
            <Button size="sm" variant="secondary" onClick={() => setYm(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }))}>
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-subtle">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const date = ymd(ym.y, ym.m, d);
              const c = byDate.get(date);
              return (
                <button
                  key={i}
                  disabled={date < today}
                  onClick={() => setPick(date)}
                  className={clsx(
                    'flex min-h-20 flex-col items-start rounded-xl border p-2 text-left text-xs transition disabled:opacity-40',
                    c ? (c.closureType === 'FULL_DAY' ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50') : 'border-line hover:border-brand-300',
                    date === today && 'ring-2 ring-brand-500',
                  )}
                >
                  <span className="text-sm font-bold">{d}</span>
                  {c && (
                    <span className={clsx('mt-1 line-clamp-2 font-medium', c.closureType === 'FULL_DAY' ? 'text-red-700' : 'text-amber-700')}>
                      {c.isPoya && <Moon className="mr-0.5 inline size-3" />}
                      {c.reason}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex gap-4 text-xs text-subtle">
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded bg-red-100" /> Closed
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded bg-amber-100" /> Special hours
            </span>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold">Upcoming closures</h2>
          <div className="mt-3 space-y-2">
            {upcoming.length === 0 && <p className="text-sm text-subtle">None.</p>}
            {upcoming.map((c) => (
              <div key={c.id} className="flex items-start justify-between gap-2 rounded-xl border border-line p-3 text-sm">
                <div>
                  <div className="font-semibold">{dateLong(c.closureDate)}</div>
                  <div className="text-subtle">{c.reason}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone={c.closureType === 'FULL_DAY' ? 'red' : 'amber'}>{c.closureType === 'FULL_DAY' ? 'closed' : `open ${time12(c.openFrom)}-${time12(c.openTo)}`}</Badge>
                    {c.closesChanneling && <Badge>channeling</Badge>}
                    {c.closesOPD && <Badge>OPD</Badge>}
                    {c.closesOnlineBooking && <Badge>online booking</Badge>}
                  </div>
                </div>
                <button title="Remove" className="text-subtle hover:text-red-600" onClick={() => window.confirm('Remove this closure?') && del.mutate(c.id)}>
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>
      {pick && (byDate.get(pick) ? null : <ClosureForm date={pick} onClose={() => setPick(null)} onSaved={(n) => { setPick(null); show(`Saved. ${n} booking(s) cancelled and patients told by SMS.`); }} />)}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

function ClosureForm({ date, onClose, onSaved }: { date: string; onClose: () => void; onSaved: (cancelled: number) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ reason: '', closureType: 'FULL_DAY' as 'FULL_DAY' | 'SPECIAL_HOURS', openFrom: '08:00', openTo: '12:00', closesChanneling: true, closesOPD: true, closesOnlineBooking: true, isPoya: false });
  const body = { ...f, closureDate: date, ...(f.closureType === 'FULL_DAY' ? { openFrom: undefined, openTo: undefined } : {}) };
  const preview = useQuery({ queryKey: ['closure-preview', JSON.stringify(body)], queryFn: () => api<{ sessions: number; bookings: number }>('/admin/closures/preview', { body: { ...body, reason: body.reason || 'preview' } }) });
  const m = useMutation({
    mutationFn: () => api<{ cancelledBookings: number }>('/admin/closures', { body }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['closures'] });
      onSaved(r.cancelledBookings);
    },
  });
  const chk = (k: 'closesChanneling' | 'closesOPD' | 'closesOnlineBooking' | 'isPoya', l: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {l}
    </label>
  );
  return (
    <Modal open onClose={onClose} title={`Close or limit ${dateLong(date)}`}>
      <div className="space-y-3">
        <Field label="Reason (shown to patients)">
          <Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Unduvap Full Moon Poya Day" />
        </Field>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" checked={f.closureType === 'FULL_DAY'} onChange={() => setF({ ...f, closureType: 'FULL_DAY' })} /> Closed all day
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={f.closureType === 'SPECIAL_HOURS'} onChange={() => setF({ ...f, closureType: 'SPECIAL_HOURS' })} /> Special hours
          </label>
        </div>
        {f.closureType === 'SPECIAL_HOURS' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Open from">
              <Input type="time" value={f.openFrom} onChange={(e) => setF({ ...f, openFrom: e.target.value })} />
            </Field>
            <Field label="Open to">
              <Input type="time" value={f.openTo} onChange={(e) => setF({ ...f, openTo: e.target.value })} />
            </Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {chk('closesChanneling', 'Channeling')}
          {chk('closesOPD', 'OPD')}
          {chk('closesOnlineBooking', 'Online booking')}
          {chk('isPoya', 'Poya day')}
        </div>
        {preview.data && (
          <div className={clsx('rounded-xl px-4 py-3 text-sm', preview.data.bookings ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-muted')}>
            This will cancel {preview.data.sessions} doctor session(s) and <b>{preview.data.bookings} booking(s)</b>. Each patient gets an SMS.
          </div>
        )}
      </div>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" disabled={f.reason.trim().length < 2} loading={m.isPending} onClick={() => m.mutate()}>
        Save closure
      </Button>
    </Modal>
  );
}
