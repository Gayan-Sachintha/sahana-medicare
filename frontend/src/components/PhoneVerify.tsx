import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api, errMsg } from '../lib/api';
import type { Patient } from '../lib/types';
import { Button, Field, Input } from './ui';

/** Sign in (or sign up) with a phone number and an SMS code. Calls onDone once the patient is signed in. */
export function PhoneVerify({ onDone, compact }: { onDone?: (p: Patient) => void; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const { setPatientSession } = useAuth();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setErr(null);
    setBusy(true);
    try {
      const r = await api<{ isNew: boolean; devCode?: string }>('/auth/patient/request-code', { body: { phone, language: i18n.language }, auth: 'none' });
      setIsNew(r.isNew);
      setDevCode(r.devCode ?? null);
      setStep('code');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setErr(null);
    setBusy(true);
    try {
      const r = await api<{ token: string; patient: Patient }>('/auth/patient/verify', {
        body: { phone, code, ...(isNew ? { fullName: name, email, preferredLanguage: i18n.language } : {}) },
        auth: 'none',
      });
      setPatientSession(r.token, r.patient);
      onDone?.(r.patient);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {step === 'phone' ? (
        <>
          <Field label={t('common.phone')}>
            <Input inputMode="tel" autoComplete="tel" placeholder="07X XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && phone && void send()} />
          </Field>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button className="w-full" onClick={send} loading={busy} disabled={phone.replace(/\D/g, '').length < 9}>
            {t('signin.sendCode')}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">{t('chat.codeSent', { phone })}</p>
          {devCode && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('signin.devCode', { code: devCode })}</p>}
          {isNew && (
            <>
              <p className="text-sm font-semibold">{t('signin.newHere')}</p>
              <Field label={t('common.fullName')}>
                <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </Field>
              <Field label={`${t('common.email')} (${t('common.optional')})`}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </Field>
            </>
          )}
          <Field label={t('signin.code')}>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-lg tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && void verify()} />
          </Field>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button className="w-full" onClick={verify} loading={busy} disabled={code.length < 6 || (isNew && name.trim().length < 2)}>
            {t('signin.verify')}
          </Button>
          <div className="flex justify-between text-xs">
            <button className="font-semibold text-brand-700" onClick={() => setStep('phone')}>
              {t('signin.changeNumber')}
            </button>
            <button className="font-semibold text-brand-700" onClick={send}>
              {t('signin.resend')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
