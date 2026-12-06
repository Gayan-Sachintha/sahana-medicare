import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, Empty, ErrorBox, Loading, PageHeader } from '../../../components/ui';
import { api } from '../../../lib/api';
import { dateLong, dateMed } from '../../../lib/format';
import type { Patient } from '../../../lib/types';

type H = { patient: Patient; consultations: { id: number; createdAt: string; symptoms: string | null; diagnosis: string | null; doctorNotes: string | null; followUpDate: string | null; doctor: { title: string; fullName: string; specialty: { nameEn: string } }; items: { id: number; medicineName: string; dosage: string; frequency: string; durationDays: number }[] }[] };

function age(dob?: string | null) {
  if (!dob) return null;
  const d = new Date(dob);
  const n = new Date();
  return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
}

export default function PatientHistory() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['doc-patient', id], queryFn: () => api<H>(`/doctor/patients/${id}/history`) });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const p = q.data.patient;
  const a = age(p.dateOfBirth);
  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
        <ChevronLeft className="size-4" /> Back
      </button>
      <PageHeader title={p.fullName} subtitle={[a != null && `${a} years`, p.gender?.toLowerCase(), p.phone, p.nic].filter(Boolean).join(' · ')} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-subtle">Blood group</div>
          <div className="font-bold">{p.bloodGroup || '-'}</div>
        </Card>
        <Card className={`p-4 ${p.allergies ? 'border-red-200 bg-red-50' : ''}`}>
          <div className="text-xs text-subtle">Allergies</div>
          <div className="font-bold">{p.allergies || 'None recorded'}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-subtle">Visits recorded</div>
          <div className="font-bold">{q.data.consultations.length}</div>
        </Card>
      </div>
      <h2 className="mb-3 font-bold">Visit history</h2>
      {q.data.consultations.length === 0 && (
        <Card>
          <Empty>No previous consultations.</Empty>
        </Card>
      )}
      <div className="relative space-y-4 border-l-2 border-brand-100 pl-6">
        {q.data.consultations.map((c) => (
          <div key={c.id} className="relative">
            <span className="absolute top-2 -left-[31px] size-3 rounded-full bg-brand-600 ring-4 ring-white" />
            <Card className="p-5">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="font-bold">{dateLong(c.createdAt.slice(0, 10))}</div>
                <div className="text-sm text-subtle">
                  {c.doctor.title} {c.doctor.fullName} · {c.doctor.specialty.nameEn}
                </div>
              </div>
              {c.symptoms && <p className="mt-2 text-sm"><b>Complaint:</b> {c.symptoms}</p>}
              {c.diagnosis && <p className="mt-1 text-sm"><b>Diagnosis:</b> {c.diagnosis}</p>}
              {c.items.length > 0 && (
                <div className="mt-3 rounded-xl bg-gray-50 p-3 text-sm">
                  {c.items.map((m) => (
                    <div key={m.id}>
                      • <b>{m.medicineName}</b> {m.dosage} · {m.frequency} · {m.durationDays} days
                    </div>
                  ))}
                </div>
              )}
              {c.doctorNotes && <p className="mt-2 text-xs text-muted italic">Note: {c.doctorNotes}</p>}
              {c.followUpDate && <p className="mt-2 text-sm text-brand-700">Follow-up: {dateMed(c.followUpDate)}</p>}
            </Card>
          </div>
        ))}
      </div>
    </div>
  );
}
