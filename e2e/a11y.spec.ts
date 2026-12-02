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

test('welcome, first day, feed, post, notifications and profile are accessible', async ({
  page,
}) => {
  await appLogin(page, 'salma.elamrani@wirky.test', 'fr');
  await expect(page.getByText(/Bienvenue chez WIRKY/)).toBeVisible();
  expect(await audit(page), 'welcome').toEqual([]);
  await page.goto('/first-day');
  await expect(page.getByText(/Arrivée à/)).toBeVisible();
  expect(await audit(page), 'first day').toEqual([]);

  await page.context().clearCookies();
  await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
  await expect(page.getByText(/Souhaitons la bienvenue/)).toBeVisible();
  expect(await audit(page), 'feed').toEqual([]);
  await page.getByRole('button', { name: 'Dire bienvenue' }).first().click();
  await expect(page.getByLabel('Écrire un message de bienvenue…')).toBeVisible();
  expect(await audit(page), 'post').toEqual([]);
  for (const path of [
    '/notifications',
    '/profile',
    '/onboarding',
    '/messages',
    '/requests',
    '/requests/new?category=it',
    '/events',
    '/tombola',
    '/community',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await audit(page), path).toEqual([]);
  }
  // A club page, with its matches and the answer buttons.
  await page.getByRole('button', { name: 'Voir le club · Club football' }).click();
  await expect(page.getByText('Match à cinq', { exact: true })).toBeVisible();
  expect(await audit(page), 'club').toEqual([]);
});
