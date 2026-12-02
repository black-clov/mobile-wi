import { expect, test } from '@playwright/test';
import { appLogin, randomTime, frTime } from './helpers';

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
  test('Salma sees her ticket, the countdown and the prizes', async ({ page }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Événements' }).click();
    await page.getByRole('button', { name: /Tombola de fin d’année, Ticket 0003/ }).click();
    await expect(page.getByText('Vous participez, Salma !')).toBeVisible();
    await expect(page.getByText('0003', { exact: true })).toBeVisible();
    await expect(page.getByLabel(/^Tirage dans \d+ jours/)).toBeVisible();
    await expect(page.getByText('Une tablette (lot de démonstration)')).toBeVisible();
    // The draw proof stays in the back-office, not in the app.
    await expect(page.getByText(/Empreinte|tirage équitable/)).toHaveCount(0);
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

/** Step 3, lot 3: WIRKY clubs (screen 11, ADR 0014) – matches and sessions. Needs fresh seed data. */
test.describe('Step 3 · clubs', () => {
  test('shows the clubs and club news; a member answers the next match and sees who is coming', async ({
    page,
  }) => {
    await appLogin(page, 'salma.benali@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Clubs' }).click();
    await expect(page.getByRole('heading', { name: 'Clubs WIRKY' })).toBeVisible();
    // .first(): the Home feed, kept mounted in the tabs, shows the same club post.
    await expect(page.getByText('Victoire 5–3 pour l’équipe WIRKY !').first()).toBeVisible();
    await expect(page.getByText(/Sessions sur la PS5 du bureau/).first()).toBeVisible();
    await expect(page.getByText(/Lisbonne|Portugal/)).toHaveCount(0);

    // Joining opens the club; leaving shows the join button again.
    await page.getByRole('button', { name: 'Rejoindre · Club running' }).click();
    await page.getByRole('button', { name: 'Quitter le club · Club running' }).click();
    await expect(
      page.getByRole('button', { name: 'Rejoindre · Club running' }).first(),
    ).toBeVisible();

    await page.goto('/community');
    await page.getByRole('button', { name: 'Voir le club · Club football' }).click();
    await expect(page.getByRole('heading', { name: 'Club football' })).toBeVisible();
    await expect(page.getByText('Match à cinq', { exact: true })).toBeVisible();
    await expect(page.getByText(/MAD|par personne/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ouvrir le plan · Match à cinq' })).toBeVisible();
    // A WhatsApp-style poll: each side shows the first names (or photos) of those who chose it.
    const answers = page.getByRole('radiogroup', { name: 'Votre réponse · Match à cinq' });
    await expect(answers.getByText('Omar', { exact: true })).toBeVisible();
    await expect(answers.getByText('Mehdi', { exact: true })).toBeVisible();
    await expect(answers.getByText('Salma', { exact: true })).toHaveCount(0);
    await answers.getByRole('radio', { name: 'Je viens' }).click();
    await expect(answers.getByRole('radio', { name: 'Je viens' })).toBeChecked();
    await expect(answers.getByText('Salma', { exact: true })).toBeVisible();
    await expect(page.getByText('3 / 10 places')).toBeVisible();
    // Changing sides moves her name to « Je ne viens pas ».
    await answers.getByRole('radio', { name: 'Je ne viens pas' }).click();
    await expect(answers.getByRole('radio', { name: 'Je ne viens pas' })).toBeChecked();
    await expect(answers.getByText('Salma', { exact: true })).toHaveCount(1);
    await expect(page.getByText('2 / 10 places')).toBeVisible();
  });

  test('a club leader proposes a match with a map link, then cancels it', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/community');
    await page.getByRole('button', { name: 'Voir le club · Club football' }).click();
    await page.getByRole('button', { name: 'Proposer un match ou une session' }).click();
    const time = randomTime(18, 22);
    const title = `Match à cinq de ${frTime(time)}`;
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await page.getByRole('textbox', { name: 'Titre', exact: true }).fill(title);
    await page.getByRole('textbox', { name: 'Date (AAAA-MM-JJ)' }).fill(day);
    await page.getByRole('textbox', { name: 'Heure (HH:MM)' }).fill(time);
    await page
      .getByRole('textbox', { name: 'Lieu', exact: true })
      .fill('Terrain à cinq, Casablanca');
    await page
      .getByRole('textbox', { name: 'Lien du plan (facultatif)' })
      .fill('https://www.google.com/maps/search/?api=1&query=Casablanca');
    await page.getByRole('textbox', { name: 'Nombre de places (facultatif)' }).fill('10');
    await page.getByRole('button', { name: 'Proposer aux membres' }).click();

    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: `Annuler ce créneau · ${title}` }).click();
    await page.getByRole('textbox', { name: 'Motif de l’annulation' }).fill('Terrain indisponible');
    await page.getByRole('button', { name: 'Confirmer l’annulation' }).click();
    await expect(page.getByText('Terrain indisponible')).toBeVisible();
  });
});
