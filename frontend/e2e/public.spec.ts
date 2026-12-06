import { expect, test } from '@playwright/test';
import { patientToken, signInAs, watchErrors } from './helpers';

test('public pages load without errors', async ({ page }) => {
  const check = watchErrors(page);
  for (const path of ['/', '/doctors', '/services', '/queue', '/about', '/contact', '/assistant', '/voice', '/signin']) {
    await page.goto(path);
    await expect(page.locator('main, #root').first()).toBeVisible();
  }
  check();
});

test('language switch changes the page to Sinhala and Tamil and is remembered', async ({ page }) => {
  await page.goto('/doctors');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find a doctor');
  await page.getByRole('button', { name: 'සිං' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'si');
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Find a doctor');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'si');
  await page.getByRole('button', { name: 'தமி' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ta');
});

test('patient finds a doctor and books a channeling number', async ({ page }) => {
  const check = watchErrors(page);
  await signInAs(page, 'patient', await patientToken());
  await page.goto('/doctors');
  // pick a doctor; the panel opens on the next day with free numbers
  await page.getByRole('button', { name: /Select/ }).first().click();
  const confirm = page.getByRole('button', { name: 'Confirm booking' });
  await expect(confirm).toBeVisible();
  if (!(await confirm.isEnabled())) {
    await page.locator('button:has(span.text-lg):not([disabled])').first().click();
    await page.locator('button', { hasText: /Number \d+/ }).first().click();
  }
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText('Booking confirmed')).toBeVisible();
  await expect(page.getByText(/SM\d{6}/).first()).toBeVisible();

  await page.goto('/my/bookings');
  await expect(page.getByText(/SM\d{6}/).first()).toBeVisible();
  check();
});

test('guest books through the AI assistant with an SMS code', async ({ page }) => {
  const check = watchErrors(page);
  await page.goto('/assistant');
  const box = page.getByPlaceholder(/Type your symptoms/);
  await box.fill('I have a skin rash for one week');
  await box.press('Enter');
  // doctor card with free times; pick the first time
  const time = page.locator('button', { hasText: /#\d+/ }).first();
  await expect(time).toBeVisible({ timeout: 30_000 });
  await time.click();
  await expect(page.getByText('Please confirm your booking')).toBeVisible();
  await page.getByPlaceholder('07X XXX XXXX').last().fill(`077${Math.floor(1_000_000 + Math.random() * 8_999_999)}`);
  await page.getByRole('button', { name: 'Send SMS code' }).click();
  const dev = page.getByText(/your code is \d{6}/).last();
  await expect(dev).toBeVisible();
  const code = (await dev.textContent())!.match(/\d{6}/)![0];
  await page.getByPlaceholder('Full name').last().fill('Chat Guest');
  await page.getByPlaceholder(/code/i).last().fill(code);
  await page.getByRole('button', { name: 'Confirm booking' }).last().click();
  await expect(page.getByText(/SM\d{6}/).last()).toBeVisible();
  check();
});
