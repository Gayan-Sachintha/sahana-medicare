import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { lkr } from '../../../lib/format';

type Svc = { id: number; name: string; nameSi: string; nameTa: string; description: string | null; category: string; price: number; doctorSharePercent: number; durationMin: number; dailyLimit: number; isOnlineBookable: boolean; needsDoctor: boolean; preparation: string | null; isActive: boolean };
type Doc = { id: number; title: string; fullName: string; specialty: { nameEn: string }; channelingPrice: number; doctorSharePercent: number };

export default function ServicesAdmin() {
  const [tab, setTab] = useState<'services' | 'fees'>('services');
  const [edit, setEdit] = useState<Svc | 'new' | null>(null);
  const { toast, show, clear } = useToast();
  const q = useQuery({ queryKey: ['admin-services'], queryFn: () => api<Svc[]>('/admin/services') });
  const docs = useQuery({ queryKey: ['admin-doctors'], queryFn: () => api<Doc[]>('/admin/doctors'), enabled: tab === 'fees' });
  return (
    <div>
      <PageHeader
        title="Services & channeling fees"
        subtitle="One price per service. Each price is split between the doctor and the hospital by the share you set."
        actions={
          tab === 'services' && (
            <Button onClick={() => setEdit('new')}>
              <Plus className="size-4" /> Add service
            </Button>
          )
        }
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'services', label: 'Lab, scans & procedures' }, { value: 'fees', label: 'Channeling fees' }]} />
      {tab === 'services' ? (
        q.isLoading ? (
          <Loading />
        ) : (
          <Card className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Split</th>
                  <th>Slot / limit</th>
                  <th>Booking</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {q.data?.map((s) => (
                  <tr key={s.id} className={s.isActive ? '' : 'opacity-50'}>
                    <td>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-subtle">
                        {s.nameSi} · {s.nameTa}
                      </div>
                    </td>
                    <td>
                      <Badge tone="brand">{s.category.toLowerCase()}</Badge>
                    </td>
                    <td className="font-semibold">{lkr(s.price)}</td>
                    <td className="text-xs text-subtle">
                      Doctor {s.doctorSharePercent}% · Hospital {100 - s.doctorSharePercent}%
                    </td>
                    <td className="text-xs">
                      {s.durationMin} min · {s.dailyLimit}/day
                    </td>
                    <td className="text-xs">{s.needsDoctor ? 'With a doctor' : s.isOnlineBookable ? 'Online + counter' : 'Counter only'}</td>
                    <td>
                      <Button size="sm" variant="ghost" onClick={() => setEdit(s)}>
                        <Pencil className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : (
        <Card className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Doctor</th>
                <th>Specialty</th>
                <th>Channeling price</th>
                <th>Doctor fee</th>
                <th>Centre fee</th>
              </tr>
            </thead>
            <tbody>
              {docs.data?.map((d) => {
                const doc = Math.round((d.channelingPrice * d.doctorSharePercent) / 100);
                return (
                  <tr key={d.id}>
                    <td className="font-medium">
                      {d.title} {d.fullName}
                    </td>
                    <td>{d.specialty.nameEn}</td>
                    <td className="font-semibold">{lkr(d.channelingPrice)}</td>
                    <td>
                      {lkr(doc)} <span className="text-xs text-subtle">({d.doctorSharePercent}%)</span>
                    </td>
                    <td>
                      {lkr(d.channelingPrice - doc)} <span className="text-xs text-subtle">({100 - d.doctorSharePercent}%)</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="p-4 text-xs text-subtle">Change a doctor's price or share in Doctors & schedules. Bookings keep the price that was set when they were made.</p>
        </Card>
      )}
      {edit && <ServiceForm s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); show('Saved'); }} />}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

function ServiceForm({ s, onClose, onSaved }: { s: Svc | null; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: s?.name ?? '', nameSi: s?.nameSi ?? '', nameTa: s?.nameTa ?? '', description: s?.description ?? '', category: s?.category ?? 'LAB', price: s?.price ?? 1000,
    doctorSharePercent: s?.doctorSharePercent ?? 0, durationMin: s?.durationMin ?? 15, dailyLimit: s?.dailyLimit ?? 40, isOnlineBookable: s?.isOnlineBookable ?? true,
    needsDoctor: s?.needsDoctor ?? false, preparation: s?.preparation ?? '', isActive: s?.isActive ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const m = useMutation({
    mutationFn: () => {
      const body = { ...f, price: Number(f.price), doctorSharePercent: Number(f.doctorSharePercent), durationMin: Number(f.durationMin), dailyLimit: Number(f.dailyLimit) };
      return s ? api(`/admin/services/${s.id}`, { method: 'PUT', body }) : api('/admin/services', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-services'] });
      void qc.invalidateQueries({ queryKey: ['services'] });
      onSaved();
    },
  });
  return (
    <Modal open onClose={onClose} title={s ? `Edit ${s.name}` : 'Add service'} wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name (English)">
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Name (Sinhala)">
          <Input value={f.nameSi} onChange={(e) => set('nameSi', e.target.value)} />
        </Field>
        <Field label="Name (Tamil)">
          <Input value={f.nameTa} onChange={(e) => set('nameTa', e.target.value)} />
        </Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => set('category', e.target.value)}>
            <option value="LAB">Lab test</option>
            <option value="SCAN">Scan</option>
            <option value="PROCEDURE">Procedure</option>
            <option value="OTHER">Other</option>
          </Select>
        </Field>
        <Field label="Price (LKR)">
          <Input type="number" value={f.price} onChange={(e) => set('price', Number(e.target.value))} />
        </Field>
        <Field label="Doctor share %">
          <Input type="number" value={f.doctorSharePercent} onChange={(e) => set('doctorSharePercent', Number(e.target.value))} />
        </Field>
        <Field label="Minutes per slot">
          <Input type="number" value={f.durationMin} onChange={(e) => set('durationMin', Number(e.target.value))} />
        </Field>
        <Field label="Daily limit">
          <Input type="number" value={f.dailyLimit} onChange={(e) => set('dailyLimit', Number(e.target.value))} />
        </Field>
        <div />
        <Field label="Description" className="sm:col-span-3">
          <Textarea value={f.description} onChange={(e) => set('description', e.target.value)} className="min-h-16" />
        </Field>
        <Field label="Preparation (shown to patients)" className="sm:col-span-3">
          <Input value={f.preparation} onChange={(e) => set('preparation', e.target.value)} placeholder="e.g. Fast for 10-12 hours" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.isOnlineBookable} onChange={(e) => set('isOnlineBookable', e.target.checked)} /> Patients can book online
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.needsDoctor} onChange={(e) => set('needsDoctor', e.target.checked)} /> Done with a doctor session
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} /> Active
        </label>
      </div>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
        Save service
      </Button>
    </Modal>
  );
}
