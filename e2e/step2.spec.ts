import { expect, test } from '@playwright/test';
import { appLogin, pick } from './helpers';

/** Step 2 (V1 intranet): requests, instant attestation, tracking, HR contact shortcuts – in French. */
test.describe('Step 2 · requests', () => {
  test('a collaborator gets an attestation de travail in seconds', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.getByRole('tab', { name: 'Demandes' }).click();
    await expect(page.getByRole('heading', { name: 'Demandes' })).toBeVisible();
    for (const area of ['RH', 'IT', 'Administration'])
      await expect(
        page.getByRole('button', { name: new RegExp(`^${area}, \\d+ demandes?$`) }),
      ).toBeVisible();

    await page.getByRole('button', { name: /Attestation de travail/ }).click();
    await page.getByRole('radio', { name: 'English' }).click();
    await page.getByRole('button', { name: 'Générer mon attestation' }).click();
    await expect(page.getByText('Votre document est prêt')).toBeVisible();
    await expect(page.getByText(/Référence D-\d{4}-\d{4}/)).toBeVisible();
    // The PDF opens from a short-lived link to the private file.
    const link = page.waitForResponse((r) => /\/me\/requests\/[^/]+\/document$/.test(r.url()));
    await page.getByRole('button', { name: 'Ouvrir le PDF' }).click();
    const { url } = (await (await link).json()) as { url: string };
    expect(url).toContain('attestations/');
  });

  test('an IT equipment request is tracked step by step', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/requests');
    await page.getByRole('button', { name: /^IT, \d+ demandes?$/ }).click();
    await page.getByRole('button', { name: /Matériel informatique/ }).click();
    const details = `Un second écran 24 pouces pour la mission, bureau ${pick(['B', 'C'])}${100 + Math.floor(Math.random() * 300)}.`;
    await page.getByLabel('Précisions (facultatif)').fill(details);
    await page.getByRole('button', { name: 'Envoyer la demande' }).click();
    await expect(page.getByText(details)).toBeVisible();
    for (const step of ['Envoyée', 'Validée', 'Commandée', 'Remise'])
      await expect(page.getByText(step, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Demandes' })).toBeVisible();
  });

  test('a call with the HR contact needs a date', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/requests/new?code=hr_call');
    await page.getByRole('button', { name: 'Envoyer la demande' }).click();
    await expect(page.getByText('Indiquez une date au format AAAA-MM-JJ.')).toBeVisible();
  });

  test('the HR contact screen offers to request a document or book a call', async ({ page }) => {
    await appLogin(page, 'omar.chraibi@wirky.test', 'fr');
    await page.goto('/messages');
    await expect(page.getByText('Leila Haddad').last()).toBeVisible();
    await page.getByRole('button', { name: 'Prendre rendez-vous' }).click();
    await expect(page.getByText('Rendez-vous avec mon contact RH').last()).toBeVisible();
    await expect(page.getByLabel('Date souhaitée')).toBeVisible();
  });
});
