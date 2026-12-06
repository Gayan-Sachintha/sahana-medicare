import { expect, test } from '@playwright/test';
import { API, patientToken, signInAs, staffToken, watchErrors } from './helpers';

const PAGES = {
  admin: ['/staff/overview', '/staff/ml', '/staff/opd', '/staff/appointments', '/staff/patients', '/staff/notifications', '/staff/doctors', '/staff/leaves',
    '/staff/services', '/staff/calendar', '/staff/chatbot', '/staff/settings', '/staff/revenue', '/staff/payments', '/staff/payouts'],
  reception: ['/staff/opd', '/staff/appointments', '/staff/patients', '/staff/notifications'],
  cashier: ['/staff/counter', '/staff/appointments'],
  doctor: ['/staff/doctor/today', '/staff/doctor/leave', '/staff/doctor/profile', '/staff/doctor/payouts'],
} as const;

for (const [role, paths] of Object.entries(PAGES)) {
  test(`${role} pages load without errors`, async ({ page }) => {
    const check = watchErrors(page);
    await signInAs(page, 'staff', await staffToken(role as keyof typeof PAGES));
    for (const p of paths) {
      await page.goto(p);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page).toHaveURL(new RegExp(p.replace(/\//g, '\\/')));
    }
    check();
  });
}

test('cashier finds a booking, takes cash and sees the receipt', async ({ page }) => {
  // make a fresh unpaid booking through the API
  const pt = await patientToken();
  const doctors = (await (await fetch(`${API}/doctors`)).json()) as { nextSession: { sessionId: number; freeSlots: number } | null }[];
  const s = doctors.find((d) => d.nextSession && d.nextSession.freeSlots > 0)!.nextSession!;
  const booking = await (
    await fetch(`${API}/patient/appointments`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${pt}` }, body: JSON.stringify({ sessionId: s.sessionId }) })
  ).json();

  const check = watchErrors(page);
  await signInAs(page, 'staff', await staffToken('cashier'));
  await page.goto('/staff/counter');
  await page.getByPlaceholder(/Booking ref/).fill(booking.referenceNo);
  await page.getByPlaceholder(/Booking ref/).press('Enter');
  await page.getByRole('button', { name: 'Cash', exact: true }).first().click();
  await expect(page.getByText(/RC-\d{2}-\d+/).first()).toBeVisible();
  await expect(page.getByText(booking.referenceNo).first()).toBeVisible();
  check();
});

test('cashier cannot open admin pages', async ({ page }) => {
  await signInAs(page, 'staff', await staffToken('cashier'));
  await page.goto('/staff/revenue');
  await expect(page).not.toHaveURL(/\/staff\/revenue/);
});
