import { expect, test } from '@playwright/test';
import { newPhone, STAFF } from './helpers';

test('patient signs in with an SMS code', async ({ page }) => {
  await page.goto('/signin');
  await page.getByPlaceholder('07X XXX XXXX').fill(newPhone());
  await page.getByRole('button', { name: 'Send code' }).click();
  const dev = page.getByText(/your code is \d{6}/);
  await expect(dev).toBeVisible();
  const code = (await dev.textContent())!.match(/\d{6}/)![0];
  await page.getByLabel('Full name').fill('Signin Test');
  await page.getByLabel('Enter the code').fill(code);
  await page.getByRole('button', { name: 'Verify & sign in' }).click();
  await expect(page).not.toHaveURL(/\/signin$/);
});

test('wrong staff password shows an error, right one opens the right portal', async ({ page }) => {
  await page.goto('/staff/login');
  await page.getByLabel('Email').fill(STAFF.cashier[0]);
  await page.getByLabel('Password').fill('WrongPass1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Wrong email or password/)).toBeVisible();
  await page.getByLabel('Password').fill(STAFF.cashier[1]);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/staff\/counter/);
});

test('staff pages need sign-in', async ({ page }) => {
  await page.goto('/staff/overview');
  await expect(page).toHaveURL(/\/staff\/login/);
});
