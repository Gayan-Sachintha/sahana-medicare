import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { dayName } from '../../../components/schedule';
import { Avatar, Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { lkr, time12 } from '../../../lib/format';
import type { Specialty } from '../../../lib/types';

type Sched = { id: number; dayOfWeek: number; startTime: string; endTime: string; roomNo: string; maxPatients: number; isActive: boolean };
type Doc = {
  id: number; title: string; fullName: string; gender: string | null; photoUrl: string | null; slmcRegNo: string; qualifications: string; experienceYears: number;
  bioEn: string | null; bioSi: string | null; bioTa: string | null; languagesSpoken: string; channelingPrice: number; doctorSharePercent: number; avgConsultMins: number;
  isActive: boolean; isVisibleToPatients: boolean; specialtyId: number; specialty: Specialty; schedules: Sched[]; user: { email: string; phone: string | null; isActive: boolean };
};

export default function Doctors() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const [tab, setTab] = useState<'doctors' | 'specialties'>('doctors');
  const [editing, setEditing] = useState<Doc | 'new' | null>(null);
  const [sched, setSched] = useState<{ doctor: Doc; s?: Sched } | null>(null);
  const docs = useQuery({ queryKey: ['admin-doctors'], queryFn: () => api<Doc[]>('/admin/doctors') });
  const specs = useQuery({ queryKey: ['admin-specs'], queryFn: () => api<(Specialty & { description?: string; keywords?: string })[]>('/admin/specialties') });
  const del = useMutation({
    mutationFn: (id: number) => api(`/admin/schedules/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-doctors'] });
      show('Schedule removed. Future sessions with no bookings were removed.');
    },
  });

  return (
    <div>
      <PageHeader
        title="Doctors & schedules"
        subtitle="Profiles, fees and the weekly timetable. Sessions for the next weeks are made from the timetable automatically."
        actions={
          tab === 'doctors' && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> Add doctor
            </Button>
          )
        }
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'doctors', label: 'Doctors' }, { value: 'specialties', label: 'Specialties (chatbot keywords)' }]} />
      {tab === 'specialties' ? (
        <Specialties list={specs.data ?? []} onSaved={() => show('Saved')} />
      ) : docs.isLoading ? (
        <Loading />
      ) : (
        <div className="space-y-3">
          {docs.data?.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="flex flex-wrap items-start gap-4">
                <Avatar name={d.fullName} src={d.photoUrl} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">
                      {d.title} {d.fullName}
                    </span>
                    {!d.isActive && <Badge tone="red">inactive</Badge>}
                    {!d.isVisibleToPatients && <Badge tone="gray">hidden from patients</Badge>}
                  </div>
                  <div className="text-sm text-subtle">
                    {d.specialty.nameEn} · {d.qualifications} · {d.slmcRegNo}
                  </div>
                  <div className="mt-1 text-xs text-subtle">
                    {d.user.email} · {d.languagesSpoken.toUpperCase()} · {d.avgConsultMins} min per patient
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-bold">{lkr(d.channelingPrice)}</div>
                  <div className="text-xs text-subtle">
                    Doctor {d.doctorSharePercent}% · Hospital {100 - d.doctorSharePercent}%
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setEditing(d)}>
                  <Pencil className="size-4" /> Edit
                </Button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {d.schedules
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <div key={s.id} className="group flex items-center gap-2 rounded-xl border border-line bg-gray-50 px-3 py-1.5 text-xs">
                      <button className="text-left" onClick={() => setSched({ doctor: d, s })}>
                        <b>{dayName(s.dayOfWeek)}</b> {time12(s.startTime)} - {time12(s.endTime)} · Room {s.roomNo} · max {s.maxPatients}
                      </button>
                      <button title="Remove" className="text-subtle hover:text-red-600" onClick={() => window.confirm('Remove this weekly session?') && del.mutate(s.id)}>
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                <button onClick={() => setSched({ doctor: d })} className="flex items-center gap-1 rounded-xl border border-dashed border-brand-300 px-3 py-1.5 text-xs font-semibold text-brand-700">
                  <CalendarPlus className="size-3.5" /> Add session
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing && <DoctorForm doc={editing === 'new' ? null : editing} specs={specs.data ?? []} onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); show(m); }} />}
      {sched && <ScheduleForm doctor={sched.doctor} s={sched.s} onClose={() => setSched(null)} onSaved={() => { setSched(null); show('Schedule saved'); }} />}
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

function DoctorForm({ doc, specs, onClose, onSaved }: { doc: Doc | null; specs: Specialty[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    title: doc?.title ?? 'Dr.', fullName: doc?.fullName ?? '', email: doc?.user.email ?? '', phone: doc?.user.phone ?? '', specialtyId: doc?.specialtyId ?? specs[0]?.id ?? 0,
    gender: doc?.gender ?? '', slmcRegNo: doc?.slmcRegNo ?? '', qualifications: doc?.qualifications ?? '', experienceYears: doc?.experienceYears ?? 0, photoUrl: doc?.photoUrl ?? '',
    bioEn: doc?.bioEn ?? '', bioSi: doc?.bioSi ?? '', bioTa: doc?.bioTa ?? '', languagesSpoken: (doc?.languagesSpoken ?? 'si,en').split(','),
    channelingPrice: doc?.channelingPrice ?? 3000, doctorSharePercent: doc?.doctorSharePercent ?? 70, avgConsultMins: doc?.avgConsultMins ?? 10,
    isActive: doc?.isActive ?? true, isVisibleToPatients: doc?.isVisibleToPatients ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const m = useMutation({
    mutationFn: () => {
      const body = { ...f, gender: f.gender || undefined, specialtyId: Number(f.specialtyId), experienceYears: Number(f.experienceYears), channelingPrice: Number(f.channelingPrice), doctorSharePercent: Number(f.doctorSharePercent), avgConsultMins: Number(f.avgConsultMins) };
      return doc ? api(`/admin/doctors/${doc.id}`, { method: 'PUT', body }) : api<{ temporaryPassword?: string }>('/admin/doctors', { body });
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin-doctors'] });
      const pw = (r as { temporaryPassword?: string })?.temporaryPassword;
      onSaved(pw ? `Doctor added. Temporary password: ${pw}` : 'Doctor saved');
    },
  });
  const docFee = Math.round((Number(f.channelingPrice) * Number(f.doctorSharePercent)) / 100);
  return (
    <Modal open onClose={onClose} title={doc ? `Edit ${doc.title} ${doc.fullName}` : 'Add doctor'} wide>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Title">
          <Input value={f.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="Full name" className="sm:col-span-3">
          <Input value={f.fullName} onChange={(e) => set('fullName', e.target.value)} />
        </Field>
        <Field label="Login email" className="sm:col-span-2">
          <Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Phone">
          <Input value={f.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Gender">
          <Select value={f.gender} onChange={(e) => set('gender', e.target.value)}>
            <option value="">-</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </Select>
        </Field>
        <Field label="Specialty" className="sm:col-span-2">
          <Select value={f.specialtyId} onChange={(e) => set('specialtyId', Number(e.target.value))}>
            {specs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nameEn}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="SLMC reg. no">
          <Input value={f.slmcRegNo} onChange={(e) => set('slmcRegNo', e.target.value)} />
        </Field>
        <Field label="Experience (years)">
          <Input type="number" value={f.experienceYears} onChange={(e) => set('experienceYears', Number(e.target.value))} />
        </Field>
        <Field label="Qualifications" className="sm:col-span-4">
          <Input value={f.qualifications} onChange={(e) => set('qualifications', e.target.value)} />
        </Field>
        <Field label="Channeling price (LKR)">
          <Input type="number" value={f.channelingPrice} onChange={(e) => set('channelingPrice', Number(e.target.value))} />
        </Field>
        <Field label="Doctor share %">
          <Input type="number" min={0} max={100} value={f.doctorSharePercent} onChange={(e) => set('doctorSharePercent', Number(e.target.value))} />
        </Field>
        <div className="flex items-end pb-2 text-sm text-subtle sm:col-span-2">
          Doctor gets {lkr(docFee)}, hospital gets {lkr(Number(f.channelingPrice) - docFee)} per patient.
        </div>
        <Field label="Minutes per patient">
          <Input type="number" value={f.avgConsultMins} onChange={(e) => set('avgConsultMins', Number(e.target.value))} />
        </Field>
        <Field label="Languages" className="sm:col-span-3">
          <div className="flex gap-4 pt-2 text-sm">
            {[['si', 'Sinhala'], ['ta', 'Tamil'], ['en', 'English']].map(([v, l]) => (
              <label key={v} className="flex items-center gap-2">
                <input type="checkbox" checked={f.languagesSpoken.includes(v)} onChange={(e) => set('languagesSpoken', e.target.checked ? [...f.languagesSpoken, v] : f.languagesSpoken.filter((x) => x !== v))} /> {l}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Photo URL (optional)" className="sm:col-span-4">
          <Input value={f.photoUrl} onChange={(e) => set('photoUrl', e.target.value)} />
        </Field>
        <Field label="About (English)" className="sm:col-span-4">
          <Textarea value={f.bioEn} onChange={(e) => set('bioEn', e.target.value)} className="min-h-16" />
        </Field>
        <Field label="About (Sinhala)" className="sm:col-span-2">
          <Textarea value={f.bioSi} onChange={(e) => set('bioSi', e.target.value)} className="min-h-16" />
        </Field>
        <Field label="About (Tamil)" className="sm:col-span-2">
          <Textarea value={f.bioTa} onChange={(e) => set('bioTa', e.target.value)} className="min-h-16" />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} /> Active (can sign in and take bookings)
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.isVisibleToPatients} onChange={(e) => set('isVisibleToPatients', e.target.checked)} /> Show to patients and chatbot
        </label>
      </div>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
        Save doctor
      </Button>
    </Modal>
  );
}

function ScheduleForm({ doctor, s, onClose, onSaved }: { doctor: Doc; s?: Sched; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ dayOfWeek: s?.dayOfWeek ?? 1, startTime: s?.startTime ?? '16:00', endTime: s?.endTime ?? '20:00', roomNo: s?.roomNo ?? '', maxPatients: s?.maxPatients ?? 20 });
  const m = useMutation({
    mutationFn: () => (s ? api(`/admin/schedules/${s.id}`, { method: 'PUT', body: f }) : api(`/admin/doctors/${doctor.id}/schedules`, { body: f })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-doctors'] });
      onSaved();
    },
  });
  return (
    <Modal open onClose={onClose} title={`${s ? 'Edit' : 'Add'} weekly session · ${doctor.title} ${doctor.fullName}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Day">
          <Select value={f.dayOfWeek} onChange={(e) => setF({ ...f, dayOfWeek: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <option key={d} value={d}>
                {dayName(d)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Room">
          <Input value={f.roomNo} onChange={(e) => setF({ ...f, roomNo: e.target.value })} />
        </Field>
        <Field label="Start">
          <Input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} />
        </Field>
        <Field label="End">
          <Input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} />
        </Field>
        <Field label="Max patients">
          <Input type="number" value={f.maxPatients} onChange={(e) => setF({ ...f, maxPatients: Number(e.target.value) })} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-subtle">Future sessions with no bookings follow the new times. Sessions that already have bookings keep their time.</p>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
        Save
      </Button>
    </Modal>
  );
}

function Specialties({ list, onSaved }: { list: (Specialty & { description?: string; keywords?: string })[]; onSaved: () => void }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<(Specialty & { keywords?: string; description?: string }) | 'new' | null>(null);
  const [f, setF] = useState({ nameEn: '', nameSi: '', nameTa: '', keywords: '', description: '' });
  const open = (s: (typeof list)[number] | 'new') => {
    setEdit(s);
    setF(s === 'new' ? { nameEn: '', nameSi: '', nameTa: '', keywords: '', description: '' } : { nameEn: s.nameEn, nameSi: s.nameSi, nameTa: s.nameTa, keywords: s.keywords ?? '', description: s.description ?? '' });
  };
  const m = useMutation({
    mutationFn: () => (edit === 'new' ? api('/admin/specialties', { body: f }) : api(`/admin/specialties/${(edit as Specialty).id}`, { method: 'PUT', body: f })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-specs'] });
      setEdit(null);
      onSaved();
    },
  });
  return (
    <>
      <Card className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>English</th>
              <th>Sinhala</th>
              <th>Tamil</th>
              <th>Doctors</th>
              <th>Symptom keywords (chatbot)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.nameEn}</td>
                <td>{s.nameSi}</td>
                <td>{s.nameTa}</td>
                <td>{s._count?.doctors}</td>
                <td className="max-w-sm truncate text-xs text-subtle">{s.keywords}</td>
                <td>
                  <Button size="sm" variant="ghost" onClick={() => open(s)}>
                    Edit
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Button className="mt-4" variant="secondary" onClick={() => open('new')}>
        <Plus className="size-4" /> Add specialty
      </Button>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Specialty">
        <div className="grid gap-3">
          <Field label="Name (English)">
            <Input value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} />
          </Field>
          <Field label="Name (Sinhala)">
            <Input value={f.nameSi} onChange={(e) => setF({ ...f, nameSi: e.target.value })} />
          </Field>
          <Field label="Name (Tamil)">
            <Input value={f.nameTa} onChange={(e) => setF({ ...f, nameTa: e.target.value })} />
          </Field>
          <Field label="Symptom keywords" hint="Comma separated, in any language. The offline chatbot uses these to pick the specialty.">
            <Textarea value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} />
          </Field>
        </div>
        {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
        <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
          Save
        </Button>
      </Modal>
    </>
  );
}
