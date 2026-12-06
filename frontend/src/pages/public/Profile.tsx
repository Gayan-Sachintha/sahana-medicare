import { useMutation } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import type { Patient } from '../../lib/types';

export default function Profile() {
  const { t } = useTranslation();
  const { patient, refreshPatient, logoutPatient } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState<Partial<Patient>>({});
  useEffect(() => {
    if (patient) setF({ ...patient, dateOfBirth: patient.dateOfBirth?.slice(0, 10) ?? '' });
  }, [patient]);
  const save = useMutation({
    mutationFn: () =>
      api('/patient/me', {
        method: 'PUT',
        body: {
          fullName: f.fullName, email: f.email ?? '', nic: f.nic ?? '', dateOfBirth: f.dateOfBirth ?? '', gender: f.gender || undefined,
          preferredLanguage: f.preferredLanguage, bloodGroup: f.bloodGroup ?? '', allergies: f.allergies ?? '', address: f.address ?? '',
        },
      }),
    onSuccess: () => void refreshPatient(),
  });
  const set = (k: keyof Patient) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  if (!patient) return null;
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('profile.title')}</h1>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            logoutPatient();
            nav('/');
          }}
        >
          <LogOut className="size-4" /> {t('common.signOut')}
        </Button>
      </div>
      <Card className="mt-6 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.fullName')} className="sm:col-span-2">
            <Input value={f.fullName ?? ''} onChange={set('fullName')} />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={patient.phone} disabled />
          </Field>
          <Field label={t('common.email')}>
            <Input type="email" value={f.email ?? ''} onChange={set('email')} />
          </Field>
          <Field label={t('common.nic')}>
            <Input value={f.nic ?? ''} onChange={set('nic')} />
          </Field>
          <Field label={t('profile.dob')}>
            <Input type="date" value={f.dateOfBirth ?? ''} onChange={set('dateOfBirth')} />
          </Field>
          <Field label={t('profile.gender')}>
            <Select value={f.gender ?? ''} onChange={set('gender')}>
              <option value="">-</option>
              <option value="MALE">{t('profile.MALE')}</option>
              <option value="FEMALE">{t('profile.FEMALE')}</option>
              <option value="OTHER">{t('profile.OTHER')}</option>
            </Select>
          </Field>
          <Field label={t('profile.lang')}>
            <Select value={f.preferredLanguage ?? 'en'} onChange={set('preferredLanguage')}>
              <option value="si">සිංහල</option>
              <option value="ta">தமிழ்</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={t('profile.blood')}>
            <Input value={f.bloodGroup ?? ''} onChange={set('bloodGroup')} maxLength={5} />
          </Field>
          <Field label={t('profile.allergies')} className="sm:col-span-2">
            <Textarea value={f.allergies ?? ''} onChange={set('allergies')} className="min-h-16" />
          </Field>
          <Field label={t('profile.address')} className="sm:col-span-2">
            <Textarea value={f.address ?? ''} onChange={set('address')} className="min-h-16" />
          </Field>
        </div>
        {save.error && <p className="mt-3 text-sm text-red-600">{errMsg(save.error)}</p>}
        {save.isSuccess && <p className="mt-3 text-sm text-brand-700">{t('common.saved')}</p>}
        <Button className="mt-5" loading={save.isPending} onClick={() => save.mutate()}>
          {t('common.save')}
        </Button>
      </Card>
    </div>
  );
}
