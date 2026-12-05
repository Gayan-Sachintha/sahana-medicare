import { HeartPulse, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button, Field, Input } from '../../components/ui';
import { homeFor } from '../../layouts/StaffLayout';
import { api, errMsg } from '../../lib/api';
import type { Role } from '../../lib/types';

export default function StaffLogin() {
  const { staff, setStaffSession } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (staff) return <Navigate to={homeFor(staff.role)} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const r = await api<{ token: string; user: { role: Role } }>('/auth/staff/login', { body: { email, password }, auth: 'none' });
      await setStaffSession(r.token);
      nav(homeFor(r.user.role));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-brand-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-brand-600">
            <HeartPulse className="size-6" />
          </div>
          <div>
            <div className="text-lg font-bold">Sahana Medicare</div>
            <div className="text-sm text-brand-300">Staff portal</div>
          </div>
        </div>
        <div>
          <h1 className="text-4xl leading-tight font-extrabold">One place for channeling, OPD queue, counter and reports.</h1>
          <p className="mt-4 max-w-md text-brand-200">Admin, doctors, cashiers and reception sign in here. Each role sees only what it needs.</p>
        </div>
        <p className="text-xs text-brand-400">Sahana Hospital · internal use only</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <Lock className="size-6" />
          </div>
          <h2 className="mt-5 text-2xl font-extrabold">Staff sign in</h2>
          <p className="mt-1 text-sm text-subtle">Use your hospital email and password.</p>
          <div className="mt-6 space-y-4">
            <Field label="Email">
              <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@sahanahospital.lk" required />
            </Field>
            <Field label="Password">
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <Button type="submit" className="w-full" size="lg" loading={busy}>
              Sign in
            </Button>
          </div>
          <Link to="/" className="mt-6 block text-center text-sm text-subtle hover:text-brand-700">
            ← Back to patient site
          </Link>
        </form>
      </div>
    </div>
  );
}
