import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

test('mobile: tab bar and pages fit the screen', async ({ page }) => {
  const check = watchErrors(page);
  for (const path of ['/', '/doctors', '/queue', '/assistant']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal scroll on ${path}`).toBeLessThanOrEqual(1);
  }
  check();
});
