import { expect, test } from '@playwright/test';
import { appLogin, linkFrom, TIMESHEETS_ON, waitForMail } from './helpers';

test.skip(!TIMESHEETS_ON, 'Timesheets are parked (ADR 0010)');

const KARIM = 'karim.approver@atlasbank.wirky.test';

/** Section 13 "Client approval": read the email, click Reject / Approve, check status and single use. */
test.describe.serial('client approval by email link (TS-05..TS-07)', () => {
  test('consultant resubmits the rejected week; client rejects with a comment, then approves; links are single-use', async ({
    page,
    browser,
  }) => {
    await appLogin(page, 'salma.benali@wirky.test');
    await page.goto('/timesheets/history');
    await page
      .getByRole('button', { name: /Rejected/ })
      .first()
      .click();
    await expect(page.getByText(/asked for changes/)).toBeVisible();

    // 1. Submit → approval email to the client.
    let since = new Date(Date.now() - 1000);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByText('Waiting for client approval')).toBeVisible();
    let html = await waitForMail(KARIM, /Timesheet to approve|Feuille de temps à valider/, since);
    const rejectUrl = linkFrom(html, /\/approve\/.+action=reject/);

    // 2. Client rejects (no account): a comment is required.
    const client = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      locale: 'en-GB',
    });
    await client.goto(rejectUrl);
    await expect(client.getByText('Salma Benali').first()).toBeVisible();
    await client.getByRole('radio', { name: 'English' }).click();
    const send = client.getByRole('button', { name: 'Send the rejection' });
    await expect(send).toBeDisabled();
    await client
      .getByLabel('Tell the consultant what to correct')
      .fill('Thursday was on site, please fix.');
    await send.click();
    await expect(
      client.getByText(/consultant will correct|consultant va la corriger/),
    ).toBeVisible();

    // 3. The same link cannot be reused.
    await client.reload();
    await expect(client.getByText(/already|déjà/)).toBeVisible();

    // 4. Consultant sees the comment, corrects and resubmits.
    await page.reload();
    await expect(page.getByText(/Thursday was on site/)).toBeVisible();
    since = new Date(Date.now() - 1000);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByText('Waiting for client approval')).toBeVisible();
    html = await waitForMail(KARIM, /Timesheet to approve|Feuille de temps à valider/, since);

    // 5. Client approves → locked.
    await client.goto(linkFrom(html, /\/approve\/.+action=approve/));
    await client.getByRole('button', { name: /^(Approve|Valider)$/ }).click();
    await expect(client.getByText(/(is approved|est validée)/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Approved by Karim Idrissi/)).toBeVisible();
    await expect(page.getByText('This timesheet can no longer be changed.')).toBeVisible();
  });
});
