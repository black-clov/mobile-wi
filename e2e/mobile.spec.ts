import { expect, test } from '@playwright/test';
import { appLogin } from './helpers';

test.describe('PWA – consultant and candidate (M2 acceptance, section 13)', () => {
  test('consultant logs in and sees the home with the assignment', async ({ page }) => {
    await appLogin(page, 'salma.consultant@wirky.test');
    await expect(page.getByText('Senior Java Developer')).toBeVisible();
    await expect(page.getByText(/Youssef Alaoui/)).toBeVisible();
    await expect(page.getByText(/Mission ends/)).toBeVisible();
  });

  test('keeps the bottom tabs on a timesheet opened from the home and from the history', async ({
    page,
  }) => {
    await appLogin(page, 'salma.consultant@wirky.test');
    await page.getByRole('button', { name: 'Fill in' }).click();
    await expect(page).toHaveURL(/\/timesheets\/[0-9a-f-]+$/);
    for (const name of ['Home', 'Timesheet', 'Profile']) {
      await expect(page.getByRole('tab', { name })).toBeVisible();
    }
    await page.getByRole('button', { name: 'History' }).click();
    await page
      .getByRole('button', { name: /Approved/ })
      .first()
      .click();
    await expect(page.getByRole('tab', { name: 'Home' })).toBeVisible();
    await page.getByRole('tab', { name: 'Home' }).click();
    await expect(page.getByText('Senior Java Developer')).toBeVisible();
  });

  test('fills the current week and submits it for approval (M2)', async ({ page }) => {
    await appLogin(page, 'salma.consultant@wirky.test');
    await page.getByRole('tab', { name: /Timesheet/ }).click();
    await expect(page.getByText(/Week of/)).toBeVisible();
    // Fill every day that is still empty: full day, remote.
    while (await page.getByText('Not filled yet').count()) {
      await page.getByText('Not filled yet').first().click();
      await page.getByRole('radio', { name: 'Full' }).click();
      await page.getByRole('radio', { name: 'Remote' }).click();
      await page.getByRole('button', { name: 'Done' }).click();
    }
    await expect(
      page
        .getByText('Saved')
        .or(page.getByText(/days filled/))
        .first(),
    ).toBeVisible();
    const submit = page.getByRole('button', { name: 'Submit for approval' });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByText('Waiting for client approval')).toBeVisible();
  });

  test('candidate uploads a document from a file and sees it in review (M4 flow)', async ({
    page,
  }) => {
    await appLogin(page, 'candidate@wirky.test');
    await page.goto('/onboarding');
    await expect(page.getByText(/Welcome aboard/)).toBeVisible();
    await expect(page.getByText('4 of 6 done')).toBeVisible();
    await page.getByRole('button', { name: /Upload highest diploma/i }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a PDF file' }).click();
    await (
      await chooser
    ).setFiles({
      name: 'diploma.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% e2e diploma\n%%EOF\n'),
    });
    await page.getByRole('button', { name: 'Send the document' }).click();
    await expect(page.getByText(/Document sent/)).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel(/Highest diploma: In review/).last()).toBeVisible();
  });
});
