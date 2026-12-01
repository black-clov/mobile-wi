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
    // Cards are buttons named after the event (the feed, kept mounted, also shows the ftour post).
    for (const title of [
      'Afterwork de décembre',
      'Quiz tech : IA et cloud',
      'Gâteau de bienvenue pour Salma',
      'Ftour du Ramadan',
    ])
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

/** Step 3, lot 2: the end-of-year tombola (screen 10). Needs fresh seed data. */
test.describe('Step 3 · tombola', () => {
  test('Salma sees her ticket, the countdown, the prizes and how the draw stays fair', async ({
    page,
  }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Événements' }).click();
    await page.getByRole('button', { name: /Tombola de fin d’année, Ticket 0003/ }).click();
    await expect(page.getByText('Vous participez, Salma !')).toBeVisible();
    await expect(page.getByText('0003', { exact: true })).toBeVisible();
    await expect(page.getByLabel(/^Tirage dans \d+ jours/)).toBeVisible();
    await expect(page.getByText('Une tablette (lot de démonstration)')).toBeVisible();
    await expect(page.getByText('Un tirage équitable')).toBeVisible();
    await expect(page.getByText(/^Empreinte : [0-9a-f]{16}…/)).toBeVisible();
  });

  test('a new hire takes part with one tap', async ({ page }) => {
    await appLogin(page, 'salma.elamrani@wirky.test', 'fr');
    await page.goto('/tombola');
    await page.getByRole('button', { name: 'Je participe' }).click();
    await expect(page.getByText('Vous participez, Salma !')).toBeVisible();
    await expect(page.getByText('0007', { exact: true })).toBeVisible();
  });

  test('the tombola announcement in the feed opens screen 10', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/feed');
    await page.getByRole('link', { name: 'Voir la tombola' }).click();
    await expect(page.getByText('Vous participez, Omar !')).toBeVisible();
  });
});

/** Step 3, lot 3: the WIRKY fan space (screen 11). Needs fresh seed data. */
test.describe('Step 3 · fan space', () => {
  test('shows kudos, club news with its photo, and the clubs to join', async ({ page }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Espace fan' }).click();
    await expect(page.getByRole('heading', { name: 'Espace fan WIRKY' })).toBeVisible();
    await expect(page.getByText('Kudos pour Inès Fassi').first()).toBeVisible();
    // .first(): the Home feed, kept mounted in the tabs, shows the same club post.
    await expect(page.getByText('Victoire 5–3 pour l’équipe WIRKY !').first()).toBeVisible();
    await expect(page.getByText('Club football', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Club gaming', { exact: true })).toBeVisible();
    await expect(page.getByText('Club running', { exact: true })).toBeVisible();

    // Salma is in the football club; she joins running, then leaves it.
    await expect(
      page.getByRole('button', { name: 'Quitter le club · Club football' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Rejoindre · Club running' }).click();
    await page.getByRole('button', { name: 'Quitter le club · Club running' }).click();
    await expect(page.getByRole('button', { name: 'Rejoindre · Club running' })).toBeVisible();
    await expect(page.getByText('1 membre', { exact: true })).toBeVisible();
  });

  test('a collaborator sends kudos to a colleague found without accents', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/community');
    await page.getByRole('button', { name: 'Envoyer un kudos' }).click();
    await page.getByLabel('Collègue').fill('ines');
    await page.getByRole('radio', { name: /Inès Fassi/ }).click();
    await page.getByRole('radio', { name: 'Bravo' }).click();
    const message = `Bravo pour la démo (e2e ${Date.now()})`;
    await page.getByLabel('Message').fill(message);
    await page.getByRole('button', { name: 'Envoyer le kudos' }).click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByText('Kudos pour Inès Fassi').first()).toBeVisible();
    await page.getByRole('button', { name: 'Supprimer mon kudos' }).click();
    await expect(page.getByRole('heading', { name: 'Espace fan WIRKY' })).toBeVisible();
    await expect(page.getByText(message)).toHaveCount(0);
  });
});
