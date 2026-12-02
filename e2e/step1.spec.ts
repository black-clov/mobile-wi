import { expect, test } from '@playwright/test';
import { appLogin, randomTime, frTime } from './helpers';

/** Step 1 (V1 intranet): welcome, first day, feed – in French, the default language. */
test.describe('Step 1 · welcome and first day', () => {
  test('a new joiner sees the welcome screen, their HR contact, and their first day', async ({
    page,
  }) => {
    await appLogin(page, 'salma.elamrani@wirky.test', 'fr');
    await expect(page.getByRole('heading', { name: /Bienvenue chez WIRKY, Salma/ })).toBeVisible();
    await expect(page.getByText(/en tant que QA Engineer/)).toBeVisible();
    await expect(page.getByText('Nadia Bennani')).toBeVisible();
    // The checklist summary (content depends on what other tests already uploaded).
    await expect(page.getByText('Avant votre premier jour')).toBeVisible();
    await expect(page.getByText(/Reste à faire|Votre dossier est complet/)).toBeVisible();
    // A new hire is already a collaborator (ADR 0011): Accueil, Demandes, Événements, Clubs
    // (step 3), Profil; the feed is one tap away.
    await expect(page.getByRole('tab')).toHaveCount(5);
    await expect(page.getByRole('tab', { name: 'Événements' })).toBeVisible();
    await page.getByRole('button', { name: /Le fil WIRKY/ }).click();
    await expect(page.getByText(/Souhaitons la bienvenue à/).first()).toBeVisible();
    await page.getByRole('tab', { name: 'Accueil' }).click();
    await expect(page.getByRole('heading', { name: /Bienvenue chez WIRKY, Salma/ })).toBeVisible();

    await page.getByRole('button', { name: 'Voir mon premier jour' }).click();
    await expect(page.getByText(/Arrivée à 09:30/)).toBeVisible();
    await expect(page.getByText('Gâteau de bienvenue avec l’équipe')).toBeVisible();
    await expect(page.getByText(/Votre CIN/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Accueil' })).toBeVisible();
  });
});

test.describe('Step 1 · company feed', () => {
  test('an employee welcomes a new joiner with a reaction and a message', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await expect(page.getByText(/Souhaitons la bienvenue à/)).toBeVisible();
    await expect(page.getByText('La tombola de fin d’année est ouverte')).toBeVisible();

    await page.getByRole('button', { name: 'Dire bienvenue' }).first().click();
    await expect(
      page
        .getByRole('heading', { name: 'Bienvenue Yassine' })
        .or(page.getByText('Bienvenue Yassine'))
        .first(),
    ).toBeVisible();
    // Reactions are emojis (👋 = Bienvenue); tapping again removes the reaction.
    const reaction = page.getByRole('button', { name: /^Bienvenue, \d+$/ });
    const before = Number((await reaction.getAttribute('aria-label'))?.split(', ')[1]);
    await expect(reaction).toHaveAttribute('aria-pressed', 'false');
    await reaction.click();
    const added = page.getByRole('button', { name: `Bienvenue, ${before + 1}` });
    await expect(added).toHaveAttribute('aria-pressed', 'true');
    await expect(added).toContainText('👋');
    await added.click();
    await expect(page.getByRole('button', { name: `Bienvenue, ${before}` })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.getByRole('button', { name: `Bienvenue, ${before}` }).click();
    await expect(page.getByRole('button', { name: `Bienvenue, ${before + 1}` })).toBeVisible();

    const message = `Bienvenue Yassine ! On t’attend pour un café à ${frTime(randomTime(9, 12))} 😊`;
    await page.getByLabel('Écrire un message de bienvenue…').fill(message);
    await page.getByRole('button', { name: 'Envoyer' }).click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByText(/Omar Chraibi/).last()).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Accueil' })).toBeVisible();
  });

  test('the welcomed person is notified of new messages', async ({ page }) => {
    await appLogin(page, 'yassine.berrada@wirky.test', 'fr');
    await page.goto('/notifications');
    await expect(page.getByText('Nouveau message de bienvenue').first()).toBeVisible();
  });
});

test.describe('HR messaging · in-app chat with the HR contact', () => {
  test('a new joiner writes to their HR contact inside the app, not by email', async ({ page }) => {
    await appLogin(page, 'salma.elamrani@wirky.test', 'fr');
    await page.getByRole('button', { name: /Écrire à Nadia/ }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(page.getByText('Nadia Bennani').last()).toBeVisible();
    await expect(page.getByText('Conversation privée avec les RH.')).toBeVisible();

    const message = `Bonjour Nadia, où dois-je me garer lundi ? J’arrive vers ${frTime(randomTime(8, 10))}.`;
    await page.getByLabel('Écrire un message…').fill(message);
    await page.getByRole('button', { name: 'Envoyer' }).click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByText(/^Vous · /).last()).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Accueil' })).toBeVisible();
  });
});
