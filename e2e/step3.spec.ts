import { expect, test } from '@playwright/test';
import { appLogin } from './helpers';

/** Step 3 (V1 intranet), lot 1: events (screen 9) – in French. Needs fresh seed data. */
test.describe('Step 3 · events', () => {
  test('a collaborator sees the events of their entity and their registrations', async ({
    page,
  }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Événements' }).click();
    await expect(page.getByRole('heading', { name: 'Événements' })).toBeVisible();
    for (const title of [
      'Afterwork de décembre',
      'Quiz tech : IA et cloud',
      'Gâteau de bienvenue pour Salma',
      'Ftour du Ramadan',
    ])
      // Cards are buttons named after the event (the feed, kept mounted, also shows the ftour post).
      await expect(page.getByRole('button', { name: new RegExp(`^${title}, `) })).toBeVisible();
    // Lisbon-only event: not for WIRKY Morocco.
    await expect(page.getByText('Dîner de Noël à Lisbonne')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Afterwork de décembre.*J’y vais/ }),
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Passés' }).click();
    await expect(page.getByRole('button', { name: /^Tournoi de baby-foot, / })).toBeVisible();
  });

  test('a full event puts the collaborator on the waiting list, which they can leave', async ({
    page,
  }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.goto('/events');
    await page.getByRole('button', { name: /Quiz tech : IA et cloud/ }).click();
    await expect(page.getByText('4 / 4 places prises · 1 en attente')).toBeVisible();
    await page.getByRole('button', { name: 'Rejoindre la liste d’attente' }).click();
    await expect(page.getByText('Liste d’attente · n° 2').first()).toBeVisible();
    await page.getByRole('button', { name: 'Quitter la liste d’attente' }).click();
    await expect(page.getByRole('button', { name: 'Rejoindre la liste d’attente' })).toBeVisible();
  });

  test('the ftour announcement in the feed opens the event', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/feed');
    await page.getByRole('link', { name: 'Voir l’événement' }).first().click();
    await expect(page.getByRole('heading', { name: 'Ftour du Ramadan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Je m’inscris' })).toBeVisible();
  });
});
