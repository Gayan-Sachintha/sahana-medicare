import { expect, type Page } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'http://localhost:4000/api';

export const STAFF = {
  admin: ['admin@sahanahospital.lk', 'Admin@123'],
  reception: ['reception@sahanahospital.lk', 'Reception@123'],
  cashier: ['cashier@sahanahospital.lk', 'Cashier@123'],
  doctor: ['doctor@sahanahospital.lk', 'Doctor@123'],
} as const;

/** A fresh Sri Lankan mobile number, so each run creates a new patient. */
export const newPhone = () => `077${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

export async function staffToken(role: keyof typeof STAFF) {
  const [email, password] = STAFF[role];
  return (await post<{ token: string }>('/auth/staff/login', { email, password })).token;
}

export async function patientToken(phone = newPhone(), fullName = 'E2E Patient') {
  const { devCode } = await post<{ devCode: string }>('/auth/patient/request-code', { phone });
  return (await post<{ token: string }>('/auth/patient/verify', { phone, code: devCode, fullName })).token;
}

/** Sign in without the form (the form itself is tested in auth.spec.ts). */
export async function signInAs(page: Page, kind: 'staff' | 'patient', token: string) {
  await page.goto('/');
  await page.evaluate(([k, t]) => localStorage.setItem(k === 'staff' ? 'sm_staff_token' : 'sm_patient_token', t), [kind, token] as const);
}

/** Fail the test on any uncaught page error. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return () => expect(errors, 'page errors').toEqual([]);
}
