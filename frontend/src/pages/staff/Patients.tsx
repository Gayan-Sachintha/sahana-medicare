import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Toast, statusTone } from '../../components/ui';
import { useToast } from '../../components/useToast';
import { api, errMsg } from '../../lib/api';
import { dateMed, time12 } from '../../lib/format';
import type { Appointment, Patient } from '../../lib/types';

type Row = Patient & { createdAt: string; lastVisit: string | null; _count: { appointments: number; queueEntries: number } };
type Detail = { patient: Patient; appointments: Appointment[]; consultations: { id: number; createdAt: string; diagnosis: string | null; symptoms: string | null; doctor: { title: string; fullName: string; specialty: { nameEn: string } }; items: { id: number; medicineName: string; dosage: string; frequency: string; durationDays: number }[] }[] };

export default function Patients() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const { toast, show, clear } = useToast();
  const list = useQuery({ queryKey: ['patients', query, page], queryFn: () => api<{ total: number; items: Row[] }>(`/staff/patients?page=${page}${query ? `&q=${encodeURIComponent(query)}` : ''}`) });
  const pages = Math.ceil((list.data?.total ?? 0) / 30);
  return (
    <div>
      <PageHeader
        title="Patients"
        subtitle={`${list.data?.total ?? 0} registered patients`}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Register patient
          </Button>
        }
      />
      <form
        className="relative mb-4 max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(q.trim());
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
        <Input className="pl-9" placeholder="Search name, phone or NIC" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <Card className="overflow-x-auto">
        {list.isLoading ? (
          <Loading />
        ) : (
          <table className="table-base">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>NIC</th>
                <th>Language</th>
                <th>Bookings</th>
                <th>OPD visits</th>
                <th>Last visit</th>
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpen(p.id)}>
                  <td className="font-medium">{p.fullName}</td>
                  <td>{p.phone}</td>
                  <td className="text-subtle">{p.nic ?? '-'}</td>
                  <td className="uppercase">{p.preferredLanguage}</td>
                  <td>{p._count.appointments}</td>
                  <td>{p._count.queueEntries}</td>
                  <td className="text-subtle">{p.lastVisit ? dateMed(p.lastVisit) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list.data?.items.length === 0 && <Empty>No patients found.</Empty>}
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
      <PatientDetail id={open} onClose={() => setOpen(null)} />
      <AddPatient open={adding} onClose={() => setAdding(false)} onDone={() => { setAdding(false); show('Patient registered'); }} />
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

export function PatientDetail({ id, onClose }: { id: number | null; onClose: () => void }) {
  const d = useQuery({ queryKey: ['patient', id], queryFn: () => api<Detail>(`/staff/patients/${id}`), enabled: !!id });
  const p = d.data?.patient;
  return (
    <Modal open={!!id} onClose={onClose} title={p?.fullName ?? 'Patient'} wide>
      {!d.data ? (
        <Loading />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Info k="Phone" v={p!.phone} />
            <Info k="NIC" v={p!.nic ?? '-'} />
            <Info k="Email" v={p!.email ?? '-'} />
            <Info k="Language" v={p!.preferredLanguage.toUpperCase()} />
            {p!.bloodGroup !== undefined && <Info k="Blood group" v={p!.bloodGroup ?? '-'} />}
            {p!.allergies !== undefined && <Info k="Allergies" v={p!.allergies ?? '-'} />}
          </div>
          <div>
            <h4 className="mb-2 text-sm font-bold">Bookings</h4>
            <div className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
              {d.data.appointments.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <div className="font-medium">{a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : a.service?.name}</div>
                    <div className="text-xs text-subtle">
                      {dateMed(a.date)} · {time12(a.time)} · {a.referenceNo}
                    </div>
                  </div>
                  <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
                </div>
              ))}
              {d.data.appointments.length === 0 && <div className="p-3 text-subtle">No bookings.</div>}
            </div>
          </div>
          {d.data.consultations.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-bold">Medical history</h4>
              <div className="space-y-2">
                {d.data.consultations.map((c) => (
                  <div key={c.id} className="rounded-xl border border-line p-3 text-sm">
                    <div className="flex justify-between">
                      <b>
                        {c.doctor.title} {c.doctor.fullName}
                      </b>
                      <span className="text-subtle">{dateMed(c.createdAt.slice(0, 10))}</span>
                    </div>
                    {c.diagnosis && <div className="mt-1">Diagnosis: {c.diagnosis}</div>}
                    {c.items.map((m) => (
                      <div key={m.id} className="text-xs text-muted">
                        • {m.medicineName} {m.dosage} · {m.frequency} · {m.durationDays}d
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

const Info = ({ k, v }: { k: string; v: string }) => (
  <div className="rounded-xl bg-gray-50 px-3 py-2">
    <div className="text-xs text-subtle">{k}</div>
    <div className="font-medium break-words">{v}</div>
  </div>
);

function AddPatient({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ fullName: '', phone: '', email: '', nic: '', preferredLanguage: 'si' });
  const m = useMutation({
    mutationFn: () => api('/staff/patients', { body: f }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['patients'] });
      setF({ fullName: '', phone: '', email: '', nic: '', preferredLanguage: 'si' });
      onDone();
    },
  });
  return (
    <Modal open={open} onClose={onClose} title="Register patient">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" className="sm:col-span-2">
          <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <Field label="Mobile">
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="07X XXX XXXX" />
        </Field>
        <Field label="NIC (optional)">
          <Input value={f.nic} onChange={(e) => setF({ ...f, nic: e.target.value })} />
        </Field>
        <Field label="Email (optional)">
          <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="SMS language">
          <Select value={f.preferredLanguage} onChange={(e) => setF({ ...f, preferredLanguage: e.target.value })}>
            <option value="si">Sinhala</option>
            <option value="ta">Tamil</option>
            <option value="en">English</option>
          </Select>
        </Field>
      </div>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
        Register
      </Button>
    </Modal>
  );
}
