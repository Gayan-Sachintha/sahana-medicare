import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokens } from '../lib/api';
import type { Patient, StaffUser } from '../lib/types';

type Ctx = {
  patient: Patient | null;
  staff: StaffUser | null;
  ready: boolean;
  setPatientSession: (token: string, p: Patient) => void;
  setStaffSession: (token: string) => Promise<void>;
  refreshPatient: () => Promise<void>;
  logoutPatient: () => void;
  logoutStaff: () => void;
};

const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [ready, setReady] = useState(false);

  const refreshPatient = useCallback(async () => {
    if (!tokens.get('patient')) return setPatient(null);
    try {
      const r = await api<{ patient: Patient }>('/auth/me', { auth: 'patient' });
      setPatient(r.patient);
    } catch {
      setPatient(null);
    }
  }, []);

  const refreshStaff = useCallback(async () => {
    if (!tokens.get('staff')) return setStaff(null);
    try {
      const r = await api<{ user: StaffUser }>('/auth/me', { auth: 'staff' });
      setStaff(r.user);
    } catch {
      setStaff(null);
    }
  }, []);

  useEffect(() => {
    void Promise.all([refreshPatient(), refreshStaff()]).finally(() => setReady(true));
    const onLogout = (e: Event) => {
      const kind = (e as CustomEvent).detail;
      if (kind === 'patient') setPatient(null);
      if (kind === 'staff') setStaff(null);
    };
    window.addEventListener('sm-logout', onLogout);
    return () => window.removeEventListener('sm-logout', onLogout);
  }, [refreshPatient, refreshStaff]);

  const value: Ctx = {
    patient,
    staff,
    ready,
    setPatientSession: (token, p) => {
      tokens.set('patient', token);
      setPatient(p);
    },
    setStaffSession: async (token) => {
      tokens.set('staff', token);
      await refreshStaff();
    },
    refreshPatient,
    logoutPatient: () => {
      tokens.set('patient', null);
      setPatient(null);
    },
    logoutStaff: () => {
      tokens.set('staff', null);
      setStaff(null);
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
