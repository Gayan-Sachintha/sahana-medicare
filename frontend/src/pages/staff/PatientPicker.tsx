import { useQuery } from '@tanstack/react-query';
import { Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Field, Input, Select } from '../../components/ui';
import { api } from '../../lib/api';

export type PatientChoice = { patientId: number; label: string } | { patient: { fullName: string; phone: string; email?: string; nic?: string; preferredLanguage: 'si' | 'en' | 'ta' } } | null;
type P = { id: number; fullName: string; phone: string; nic?: string | null };

/** Find an existing patient by name / phone / NIC, or enter a new one. */
export function PatientPicker({ value, onChange }: { value: PatientChoice; onChange: (v: PatientChoice) => void }) {
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'find' | 'new'>('find');
  const [np, setNp] = useState({ fullName: '', phone: '', nic: '', preferredLanguage: 'si' as 'si' | 'en' | 'ta' });
  const res = useQuery({ queryKey: ['pp', q], queryFn: () => api<{ items: P[] }>(`/staff/patients?q=${encodeURIComponent(q)}`), enabled: mode === 'find' && q.trim().length >= 2 });

  const setNew = (k: keyof typeof np, v: string) => {
    const n = { ...np, [k]: v };
    setNp(n);
    onChange(n.fullName.trim().length >= 2 && n.phone.replace(/\D/g, '').length >= 9 ? { patient: { fullName: n.fullName, phone: n.phone, nic: n.nic, preferredLanguage: n.preferredLanguage } } : null);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-sm">
        <button className={`rounded-lg px-3 py-1.5 font-semibold ${mode === 'find' ? 'bg-brand-50 text-brand-800' : 'text-subtle'}`} onClick={() => setMode('find')}>
          <Search className="mr-1 inline size-4" /> Existing patient
        </button>
        <button
          className={`rounded-lg px-3 py-1.5 font-semibold ${mode === 'new' ? 'bg-brand-50 text-brand-800' : 'text-subtle'}`}
          onClick={() => {
            setMode('new');
            onChange(null);
          }}
        >
          <UserPlus className="mr-1 inline size-4" /> New patient
        </button>
      </div>
      {mode === 'find' ? (
        <>
          {value && 'patientId' in value ? (
            <div className="flex items-center justify-between rounded-xl border border-brand-300 bg-brand-50 px-3 py-2 text-sm">
              <span className="font-semibold">{value.label}</span>
              <button className="text-xs font-semibold text-brand-700" onClick={() => onChange(null)}>
                Change
              </button>
            </div>
          ) : (
            <>
              <Input placeholder="Search name, phone or NIC" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              <div className="max-h-44 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {res.data?.items.map((p) => (
                  <button key={p.id} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-gray-50" onClick={() => onChange({ patientId: p.id, label: `${p.fullName} · ${p.phone}` })}>
                    <span className="font-medium">{p.fullName}</span>
                    <span className="text-subtle">{p.phone}</span>
                  </button>
                ))}
                {q.length >= 2 && res.data?.items.length === 0 && <div className="px-3 py-3 text-sm text-subtle">No patient found. Use “New patient”.</div>}
                {q.length < 2 && <div className="px-3 py-3 text-sm text-subtle">Type at least 2 letters.</div>}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name">
            <Input value={np.fullName} onChange={(e) => setNew('fullName', e.target.value)} />
          </Field>
          <Field label="Mobile (for SMS)">
            <Input value={np.phone} onChange={(e) => setNew('phone', e.target.value)} placeholder="07X XXX XXXX" />
          </Field>
          <Field label="NIC (optional)">
            <Input value={np.nic} onChange={(e) => setNew('nic', e.target.value)} />
          </Field>
          <Field label="SMS language">
            <Select value={np.preferredLanguage} onChange={(e) => setNew('preferredLanguage', e.target.value)}>
              <option value="si">Sinhala</option>
              <option value="ta">Tamil</option>
              <option value="en">English</option>
            </Select>
          </Field>
        </div>
      )}
    </div>
  );
}
