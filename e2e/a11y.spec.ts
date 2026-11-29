import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { appLogin } from './helpers';

/** NF-06 / section 13: no serious or critical axe violations on R1 screens. */
async function audit(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}

test('login screen is accessible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Email').first()).toBeVisible();
  expect(await audit(page)).toEqual([]);
});

test('home, timesheet, onboarding and profile are accessible', async ({ page }) => {
  await appLogin(page, 'omar.consultant@wirky.test');
  await expect(page.getByText('DevOps Engineer')).toBeVisible();
  expect(await audit(page)).toEqual([]);
  for (const path of ['/timesheet', '/timesheets/history', '/notifications', '/profile']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await audit(page), path).toEqual([]);
  }
});
