import { describe, expect, it, vi } from 'vitest';
import { api, tokens } from './api';
import { mockApi } from '../test/utils';
import i18n from '../i18n';

describe('api()', () => {
  it('sends the staff token to staff areas and the patient token elsewhere', async () => {
    tokens.set('staff', 'STAFF');
    tokens.set('patient', 'PATIENT');
    const calls = mockApi(() => [200, { ok: true }]);
    await api('/admin/overview');
    await api('/patient/me');
    await api('/doctors', { auth: 'none' });
    expect(calls[0].headers.authorization).toBe('Bearer STAFF');
    expect(calls[1].headers.authorization).toBe('Bearer PATIENT');
    expect(calls[2].headers.authorization).toBeUndefined();
  });

  it('returns the server error message', async () => {
    mockApi(() => [409, { error: 'This booking is already paid.' }]);
    await expect(api('/patient/appointments/1/cancel', { body: {} })).rejects.toMatchObject({ status: 409, message: 'This booking is already paid.' });
  });

  it('signs out and tells the app on 401', async () => {
    tokens.set('staff', 'OLD');
    const seen = vi.fn();
    window.addEventListener('sm-logout', seen);
    mockApi(() => [401, { error: 'Please sign in' }]);
    await expect(api('/staff/appointments')).rejects.toMatchObject({ status: 401 });
    expect(tokens.get('staff')).toBeNull();
    expect(seen).toHaveBeenCalled();
    window.removeEventListener('sm-logout', seen);
  });

  it('shows a friendly message when a proxy returns an HTML error page', async () => {
    globalThis.fetch = (async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })) as typeof fetch;
    await expect(api('/doctors')).rejects.toMatchObject({ status: 502, message: i18n.t('common.errServer') });
  });

  it('shows a no-internet message in the patient language', async () => {
    await i18n.changeLanguage('si');
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(api('/doctors')).rejects.toMatchObject({ status: 0, message: i18n.t('common.errNetwork') });
    expect(i18n.t('common.errNetwork')).toMatch(/අන්තර්ජාල/);
  });
});
