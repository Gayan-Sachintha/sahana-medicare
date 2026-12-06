import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { BellRing, ChevronLeft, FileText, History, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Textarea, Toast, statusTone } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateLong, time12 } from '../../../lib/format';
import type { Appointment } from '../../../lib/types';

type P = Appointment & { estimatedTime: string; hasConsultation: boolean };
type D = { session: { id: number; date: string; startTime: string; endTime: string; roomNo: string; status: string; currentNo: number; maxPatients: number }; patients: P[] };

export default function SessionPatients() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [consult, setConsult] = useState<P | null>(null);
  const q = useQuery({ queryKey: ['doc-session', id], queryFn: () => api<D>(`/doctor/sessions/${id}/patients`), refetchInterval: 20_000 });
  const next = useMutation({
    mutationFn: () => api<{ done: boolean; currentNo: number }>(`/doctor/sessions/${id}/next`, { body: {} }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['doc-session', id] });
      show(r.done ? 'No more patients. Session completed.' : `Calling No. ${r.currentNo}`);
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  const noShow = useMutation({
    mutationFn: (aid: number) => api(`/staff/appointments/${aid}/status`, { method: 'PATCH', body: { status: 'NO_SHOW' } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['doc-session', id] }),
  });
  if (!q.data) return <Loading />;
  const { session: s, patients } = q.data;
  const active = patients.filter((p) => p.status !== 'CANCELLED');
  const current = active.find((p) => p.status === 'IN_CONSULTATION');
  return (
    <div>
      <Link to="/staff/doctor/today" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
        <ChevronLeft className="size-4" /> Today
      </Link>
      <PageHeader
        title={`${dateLong(s.date)} · ${time12(s.startTime)} - ${time12(s.endTime)}`}
        subtitle={`Room ${s.roomNo} · ${active.length} patients · ${active.filter((p) => p.status === 'COMPLETED').length} seen`}
        actions={
          s.status !== 'CANCELLED' &&
          s.status !== 'COMPLETED' && (
            <Button size="lg" loading={next.isPending} onClick={() => next.mutate()}>
              <BellRing className="size-5" /> {current ? 'Finish & call next' : 'Call first patient'}
            </Button>
          )
        }
      />
      {current && (
        <Card className="mb-4 flex flex-wrap items-center gap-4 border-2 border-brand-600 p-5">
          <div className="text-4xl font-extrabold text-brand-700">#{current.appointmentNo}</div>
          <div className="flex-1">
            <div className="text-lg font-bold">{current.patient.fullName}</div>
            <div className="text-sm text-subtle">
              {current.patient.phone} {current.patient.allergies ? `· Allergies: ${current.patient.allergies}` : ''}
            </div>
          </div>
          <Link to={`/staff/doctor/patient/${current.patient.id}`}>
            <Button variant="secondary">
              <History className="size-4" /> History
            </Button>
          </Link>
          <Button onClick={() => setConsult(current)}>
            <FileText className="size-4" /> Notes & prescription
          </Button>
        </Card>
      )}
      <Card className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>No</th>
              <th>Time</th>
              <th>Patient</th>
              <th>Channel</th>
              <th>Paid</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {patients.map((p) => (
              <tr key={p.id} className={clsx(p.status === 'CANCELLED' && 'opacity-40', p.status === 'IN_CONSULTATION' && 'bg-brand-25')}>
                <td className="font-bold">#{p.appointmentNo}</td>
                <td>{time12(p.estimatedTime)}</td>
                <td>
                  <Link to={`/staff/doctor/patient/${p.patient.id}`} className="font-medium hover:text-brand-700">
                    {p.patient.fullName}
                  </Link>
                  <div className="text-xs text-subtle">{p.patient.phone}</div>
                </td>
                <td className="text-xs">{p.bookingChannel.toLowerCase().replace('_', '-')}</td>
                <td>
                  <Badge tone={statusTone(p.paymentStatus)}>{p.paymentStatus.toLowerCase()}</Badge>
                </td>
                <td>
                  <Badge tone={statusTone(p.status)}>{p.status.replace('_', ' ').toLowerCase()}</Badge>
                </td>
                <td className="text-right whitespace-nowrap">
                  {p.status !== 'CANCELLED' && p.status !== 'NO_SHOW' && (
                    <Button size="sm" variant={p.hasConsultation ? 'ghost' : 'secondary'} onClick={() => setConsult(p)}>
                      <FileText className="size-4" /> {p.hasConsultation ? 'View notes' : 'Notes'}
                    </Button>
                  )}
                  {(p.status === 'BOOKED' || p.status === 'CHECKED_IN') && s.currentNo > (p.appointmentNo ?? 0) && (
                    <Button size="sm" variant="ghost" onClick={() => noShow.mutate(p.id)}>
                      No-show
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {consult && <ConsultModal a={consult} onClose={() => setConsult(null)} onSaved={() => { setConsult(null); show('Saved. The patient can see the prescription in My bookings.'); void qc.invalidateQueries({ queryKey: ['doc-session', id] }); }} />}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

type Item = { medicineName: string; dosage: string; frequency: string; durationDays: number };
function ConsultModal({ a, onClose, onSaved }: { a: P; onClose: () => void; onSaved: () => void }) {
  const existing = useQuery({ queryKey: ['consult', a.id], queryFn: () => api<{ symptoms: string | null; diagnosis: string | null; doctorNotes: string | null; followUpDate: string | null; items: Item[] } | null>(`/doctor/consultations/by-visit?appointmentId=${a.id}`) });
  const [f, setF] = useState({ symptoms: '', diagnosis: '', doctorNotes: '', followUpDate: '' });
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const c = existing.data;
    if (c) {
      setF({ symptoms: c.symptoms ?? '', diagnosis: c.diagnosis ?? '', doctorNotes: c.doctorNotes ?? '', followUpDate: c.followUpDate ?? '' });
      setItems(c.items.map(({ medicineName, dosage, frequency, durationDays }) => ({ medicineName, dosage, frequency, durationDays })));
    }
  }, [existing.data]);
  const save = useMutation({ mutationFn: () => api('/doctor/consultations', { body: { appointmentId: a.id, ...f, items: items.filter((i) => i.medicineName.trim()) } }), onSuccess: onSaved });
  const setItem = (i: number, k: keyof Item, v: string) => setItems((l) => l.map((x, j) => (j === i ? { ...x, [k]: k === 'durationDays' ? Number(v) : v } : x)));
  return (
    <Modal open onClose={onClose} title={`#${a.appointmentNo} · ${a.patient.fullName}`} wide>
      {existing.isLoading ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Symptoms / complaint">
              <Textarea value={f.symptoms} onChange={(e) => setF({ ...f, symptoms: e.target.value })} className="min-h-20" />
            </Field>
            <Field label="Diagnosis">
              <Textarea value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.target.value })} className="min-h-20" />
            </Field>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold">Prescription</span>
              <Button size="sm" variant="ghost" onClick={() => setItems([...items, { medicineName: '', dosage: '', frequency: '', durationDays: 5 }])}>
                <Plus className="size-4" /> Add medicine
              </Button>
            </div>
            <div className="space-y-2">
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[2fr_1fr_1fr_80px_auto] gap-2">
                  <Input placeholder="Medicine" value={it.medicineName} onChange={(e) => setItem(i, 'medicineName', e.target.value)} />
                  <Input placeholder="Dose e.g. 500mg" value={it.dosage} onChange={(e) => setItem(i, 'dosage', e.target.value)} />
                  <Input placeholder="e.g. 1-0-1" value={it.frequency} onChange={(e) => setItem(i, 'frequency', e.target.value)} />
                  <Input type="number" title="Days" value={it.durationDays} onChange={(e) => setItem(i, 'durationDays', e.target.value)} />
                  <button className="px-1 text-subtle hover:text-red-600" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              {items.length === 0 && <p className="text-sm text-subtle">No medicines added.</p>}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_200px]">
            <Field label="Private notes (only doctors see these)">
              <Textarea value={f.doctorNotes} onChange={(e) => setF({ ...f, doctorNotes: e.target.value })} className="min-h-16" />
            </Field>
            <Field label="Follow-up date">
              <Input type="date" value={f.followUpDate} onChange={(e) => setF({ ...f, followUpDate: e.target.value })} />
            </Field>
          </div>
          {save.error && <p className="text-sm text-red-600">{errMsg(save.error)}</p>}
          <Button className="w-full" loading={save.isPending} onClick={() => save.mutate()}>
            Save & mark seen
          </Button>
        </div>
      )}
    </Modal>
  );
}
