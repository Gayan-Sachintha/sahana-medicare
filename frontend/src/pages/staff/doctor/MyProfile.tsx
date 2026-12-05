import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { dayName } from '../../../components/schedule';
import { Avatar, Button, Card, Field, Input, Loading, PageHeader, Textarea, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { time12 } from '../../../lib/format';
import { ChangePassword } from '../admin/Settings';

type P = { title: string; fullName: string; photoUrl: string | null; slmcRegNo: string; qualifications: string; experienceYears: number; bioEn: string | null; bioSi: string | null; bioTa: string | null; languagesSpoken: string; avgConsultMins: number; specialty: { nameEn: string }; schedules: { id: number; dayOfWeek: number; startTime: string; endTime: string; roomNo: string; maxPatients: number }[]; user: { email: string } };

export default function MyProfile() {
  const { toast, show, clear } = useToast();
  const q = useQuery({ queryKey: ['doc-profile'], queryFn: () => api<P>('/doctor/profile') });
  const [f, setF] = useState({ photoUrl: '', qualifications: '', experienceYears: 0, bioEn: '', bioSi: '', bioTa: '', languagesSpoken: ['si', 'en'], avgConsultMins: 10 });
  useEffect(() => {
    const d = q.data;
    if (d) setF({ photoUrl: d.photoUrl ?? '', qualifications: d.qualifications, experienceYears: d.experienceYears, bioEn: d.bioEn ?? '', bioSi: d.bioSi ?? '', bioTa: d.bioTa ?? '', languagesSpoken: d.languagesSpoken.split(','), avgConsultMins: d.avgConsultMins });
  }, [q.data]);
  const save = useMutation({ mutationFn: () => api('/doctor/profile', { method: 'PUT', body: f }), onSuccess: () => show('Profile saved. Patients see it now.'), onError: (e) => show(errMsg(e), 'red') });
  if (!q.data) return <Loading />;
  const d = q.data;
  return (
    <div>
      <PageHeader title="My profile & schedule" subtitle="You can edit what patients see. Fees and the timetable are set by the admin." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card className="p-6">
          <div className="mb-5 flex items-center gap-4">
            <Avatar name={d.fullName} src={f.photoUrl || d.photoUrl} size={72} />
            <div>
              <div className="text-xl font-bold">
                {d.title} {d.fullName}
              </div>
              <div className="text-sm text-subtle">
                {d.specialty.nameEn} · {d.slmcRegNo} · {d.user.email}
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Qualifications" className="sm:col-span-2">
              <Input value={f.qualifications} onChange={(e) => setF({ ...f, qualifications: e.target.value })} />
            </Field>
            <Field label="Experience (years)">
              <Input type="number" value={f.experienceYears} onChange={(e) => setF({ ...f, experienceYears: Number(e.target.value) })} />
            </Field>
            <Field label="Minutes per patient" hint="Used for patients' estimated times">
              <Input type="number" value={f.avgConsultMins} onChange={(e) => setF({ ...f, avgConsultMins: Number(e.target.value) })} />
            </Field>
            <Field label="Photo URL" className="sm:col-span-2">
              <Input value={f.photoUrl} onChange={(e) => setF({ ...f, photoUrl: e.target.value })} />
            </Field>
            <Field label="Languages" className="sm:col-span-2">
              <div className="flex gap-4 pt-1 text-sm">
                {[['si', 'Sinhala'], ['ta', 'Tamil'], ['en', 'English']].map(([v, l]) => (
                  <label key={v} className="flex items-center gap-2">
                    <input type="checkbox" checked={f.languagesSpoken.includes(v)} onChange={(e) => setF({ ...f, languagesSpoken: e.target.checked ? [...f.languagesSpoken, v] : f.languagesSpoken.filter((x) => x !== v) })} /> {l}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="About me (English)" className="sm:col-span-2">
              <Textarea value={f.bioEn} onChange={(e) => setF({ ...f, bioEn: e.target.value })} />
            </Field>
            <Field label="About me (Sinhala)">
              <Textarea value={f.bioSi} onChange={(e) => setF({ ...f, bioSi: e.target.value })} />
            </Field>
            <Field label="About me (Tamil)">
              <Textarea value={f.bioTa} onChange={(e) => setF({ ...f, bioTa: e.target.value })} />
            </Field>
          </div>
          <Button className="mt-5" loading={save.isPending} onClick={() => save.mutate()}>
            Save profile
          </Button>
        </Card>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-bold">Weekly schedule</h2>
            <div className="mt-3 divide-y divide-line text-sm">
              {d.schedules.map((s) => (
                <div key={s.id} className="flex justify-between py-2">
                  <b>{dayName(s.dayOfWeek)}</b>
                  <span>
                    {time12(s.startTime)} - {time12(s.endTime)}
                  </span>
                  <span className="text-subtle">
                    Room {s.roomNo} · {s.maxPatients}
                  </span>
                </div>
              ))}
            </div>
          </Card>
          <ChangePassword />
        </div>
      </div>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}
