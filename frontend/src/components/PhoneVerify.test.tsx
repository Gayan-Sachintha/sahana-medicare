import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PhoneVerify } from './PhoneVerify';
import { mockApi, renderApp } from '../test/utils';
import { tokens } from '../lib/api';

describe('PhoneVerify (SMS sign-in)', () => {
  it('new patient: asks for the name, then signs in and stores the token', async () => {
    const calls = mockApi((_m, path) => {
      if (path === '/auth/patient/request-code') return [200, { sent: true, isNew: true, devCode: '123456' }];
      if (path === '/auth/patient/verify') return [200, { token: 'TOK', patient: { id: 9, fullName: 'Nimal Perera', phone: '0771112223' } }];
      return [404, { error: 'Not found' }];
    });
    const done = vi.fn();
    renderApp(<PhoneVerify onDone={done} />);

    const send = screen.getByRole('button', { name: 'Send code' });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText('07X XXX XXXX'), '0771112223');
    await userEvent.click(send);

    expect(await screen.findByText(/your code is 123456/)).toBeInTheDocument();
    const verify = screen.getByRole('button', { name: 'Verify & sign in' });
    await userEvent.type(screen.getByLabelText('Enter the code'), '12ab3456');
    expect(verify).toBeDisabled(); // name still missing
    await userEvent.type(screen.getByLabelText('Full name'), 'Nimal Perera');
    await userEvent.click(verify);

    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(calls[1].body).toMatchObject({ phone: '0771112223', code: '123456', fullName: 'Nimal Perera' });
    expect(tokens.get('patient')).toBe('TOK');
  });

  it('shows the server error for a wrong code', async () => {
    mockApi((_m, path) =>
      path === '/auth/patient/request-code' ? [200, { sent: true, isNew: false }] : [400, { error: 'Wrong code. Please check the SMS and try again.' }],
    );
    renderApp(<PhoneVerify />);
    await userEvent.type(screen.getByPlaceholderText('07X XXX XXXX'), '0771234567');
    await userEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await userEvent.type(await screen.findByLabelText('Enter the code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Verify & sign in' }));
    expect(await screen.findByText('Wrong code. Please check the SMS and try again.')).toBeInTheDocument();
  });
});
