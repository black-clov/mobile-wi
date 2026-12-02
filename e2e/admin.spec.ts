import { expect, test, type Browser, type Page } from '@playwright/test';
import { authenticator } from 'otplib';
import { API, PASSWORD, TIMESHEETS_ON, TOTP_SECRET, pick, randomTime, frTime } from './helpers';

/** Signs in to the back-office with password + TOTP (AU-05), in English. */
async function staffLogin(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  await ctx.addInitScript(() => localStorage.setItem('wirky.admin.locale', 'en'));
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.locator('button[type=submit]').click();
  const code = page
    .locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]')
    .first();
  await expect(code).toBeVisible();
  await code.fill(authenticator.generate(TOTP_SECRET));
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  return page;
}

test.describe.serial('back-office (section 13)', () => {
  test('rejects a wrong TOTP code', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[type=email]').fill('hr@wirky.test');
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.locator('button[type=submit]').click();
    const code = page
      .locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]')
      .first();
    await code.fill('000000');
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeHidden();
    await expect(page.getByText(/code/i).first()).toBeVisible();
  });

  test('HR creates a client; the delivery manager creates an assignment', async ({ browser }) => {
    const hr = await staffLogin(browser, 'hr@wirky.test');
    await hr.goto('/clients/new');
    await hr.getByRole('textbox', { name: 'Name', exact: true }).fill('E2E Insurance');
    await hr.getByRole('textbox', { name: 'Country', exact: true }).fill('MA');
    await hr.getByRole('button', { name: 'Create' }).click();
    await expect(hr.getByRole('heading', { name: 'E2E Insurance' })).toBeVisible();

    const dm = await staffLogin(browser, 'delivery@wirky.test');
    await dm.goto('/assignments/new');
    await dm
      .getByRole('combobox', { name: 'Collaborator', exact: true })
      .selectOption({ label: 'Yassine Berrada (WMA-0051)' });
    await dm
      .getByRole('combobox', { name: 'Client', exact: true })
      .selectOption({ label: 'Atlas Bank' });
    await dm
      .getByRole('group', { name: /Client approvers/ })
      .getByRole('checkbox')
      .first()
      .check();
    await dm.getByRole('textbox', { name: 'Role', exact: true }).fill('Java Developer');
    await dm.getByRole('textbox', { name: 'Start date', exact: true }).fill('2026-12-07');
    await dm.getByRole('textbox', { name: 'End date', exact: true }).fill('2027-06-30');
    await dm.getByRole('textbox', { name: 'Daily rate (excl. tax)', exact: true }).fill('3200');
    await dm.getByRole('button', { name: 'Create' }).click();
    await expect(dm.getByText('Java Developer').first()).toBeVisible();
    await expect(dm).not.toHaveURL(/\/new$/);
  });

  test('HR reviews documents: rejects with a reason and accepts', async ({ browser }) => {
    const hr = await staffLogin(browser, 'hr@wirky.test');
    await hr.goto('/documents');
    const cin = hr.getByRole('row', { name: /Yassine Berrada National ID card/ });
    await cin.getByRole('button', { name: 'Reject' }).click();
    const dialog = hr.getByRole('dialog');
    await dialog.getByRole('textbox').first().fill('The photo is blurry, please retake it.');
    await dialog.getByRole('button', { name: /Reject/ }).click();
    await expect(cin).toBeHidden();
    const diploma = hr.getByRole('row', { name: /Yassine Berrada Highest diploma/ });
    await diploma.getByRole('button', { name: 'Accept' }).click();
    const confirm = hr.getByRole('dialog');
    if (await confirm.isVisible()) await confirm.getByRole('button', { name: /Accept/ }).click();
    await expect(diploma).toBeHidden();
  });

  test('delivery manager approves on behalf after 3 working days (TS-08)', async ({ browser }) => {
    test.skip(!TIMESHEETS_ON, 'Timesheets are parked (ADR 0010)');
    const dm = await staffLogin(browser, 'delivery@wirky.test');
    await dm.goto('/timesheets?status=submitted');
    await dm.getByRole('row', { name: /Omar Chraibi/ }).click();
    await dm.getByRole('button', { name: /Approve on behalf/i }).click();
    const dialog = dm.getByRole('dialog');
    await dialog.getByRole('textbox').first().fill('Client confirmed by phone.');
    await dialog.getByRole('button', { name: /Confirm|Approve/ }).click();
    await expect(dm.getByText(/on behalf/i).first()).toBeVisible();
    await expect(dm.getByText('Approved').first()).toBeVisible();
  });

  test('finance downloads the XLSX/CSV export and a timesheet PDF (TS-11, TS-12)', async ({
    browser,
  }) => {
    test.skip(!TIMESHEETS_ON, 'Timesheets are parked (ADR 0010)');
    const fin = await staffLogin(browser, 'finance@wirky.test');
    await fin.goto('/timesheets');
    const [xlsx] = await Promise.all([
      fin.waitForEvent('download'),
      fin.getByRole('button', { name: 'Export XLSX' }).click(),
    ]);
    expect(xlsx.suggestedFilename()).toMatch(/wirky-timesheets-\d{4}-\d{2}\.xlsx/);
    const [csv] = await Promise.all([
      fin.waitForEvent('download'),
      fin.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    expect(csv.suggestedFilename()).toMatch(/\.csv$/);

    await fin
      .getByRole('combobox', { name: 'Status', exact: true })
      .selectOption({ label: 'Approved' });
    await fin
      .getByRole('row', { name: /Approved/ })
      .first()
      .click();
    // The tab opens blank first (avoids popup blockers), then loads the 5-minute presigned PDF URL.
    const pdfRequest = fin.context().waitForEvent('request', {
      predicate: (r) => /timesheets\/.+\.pdf/.test(r.url()),
      timeout: 45_000,
    });
    await fin.getByRole('button', { name: /PDF/ }).click();
    const res = await fin.request.get((await pdfRequest).url());
    expect(res.ok()).toBe(true);
    expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');
  });
});

/** Calls the API as a person (collaborators have no 2FA). */
async function asPerson(email: string) {
  const login = await fetch(`${API}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` };
  return {
    send: (body: string) =>
      fetch(`${API}/api/v1/me/conversation/messages`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ body }),
      }),
    thread: async () =>
      (await (await fetch(`${API}/api/v1/me/conversation`, { headers })).json()) as {
        messages: { body: string; fromStaff: boolean }[];
      },
  };
}

test.describe('HR messaging · back-office inbox', () => {
  test('the HR contact answers a new joiner from the inbox; the answer reaches the app', async ({
    browser,
  }) => {
    const salma = await asPerson('salma.elamrani@wirky.test');
    const arrival = randomTime(9, 11);
    const question = `Can I come at ${arrival} on my first day? My train gets in a bit late.`;
    expect((await salma.send(question)).status).toBe(201);

    const nadia = await staffLogin(browser, 'recruiter@wirky.test');
    await nadia
      .getByRole('navigation', { name: 'Menu' })
      .getByRole('link', { name: /Messages/ })
      .click();
    await expect(nadia).toHaveURL(/\/messages$/);
    await nadia
      .getByRole('main')
      .getByRole('link', { name: /Salma El Amrani/ })
      .click();
    await expect(nadia).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(nadia.getByText(question)).toBeVisible();

    const answer = `Yes, ${arrival} is fine. Ask for me at reception, I'll come down.`;
    await nadia.getByRole('textbox', { name: 'Message' }).fill(answer);
    await nadia.getByRole('button', { name: 'Send' }).click();
    await expect(nadia.getByText(answer)).toBeVisible();

    // The inbox shows the answer at once; wait until the API has stored it before reading the thread.
    await expect
      .poll(async () => (await salma.thread()).messages.at(-1))
      .toMatchObject({ body: answer, fromStaff: true });
  });
});

test.describe('Step 2 · back-office request queue', () => {
  test('the super admin hands over IT equipment; Finance has no request queue', async ({
    browser,
  }) => {
    const admin = await staffLogin(browser, 'super.admin@wirky.test');
    await admin
      .getByRole('navigation', { name: 'Menu' })
      .getByRole('link', { name: /Requests/ })
      .click();
    await expect(admin).toHaveURL(/\/requests/);
    await admin
      .getByRole('main')
      .getByRole('link', { name: /D-\d{4}-0042/ })
      .click();
    await expect(admin.getByText('Salma Benali').first()).toBeVisible();
    await admin.getByRole('button', { name: /^Finish: Handed over/ }).click();
    await expect(admin.getByText('Done').first()).toBeVisible();

    // Salary topics stay with Finance outside the app: no request queue for Finance.
    const fin = await staffLogin(browser, 'finance@wirky.test');
    await expect(
      fin.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: /Requests/ }),
    ).toHaveCount(0);
  });
});

test.describe('Step 3 · back-office events', () => {
  test('HR creates an event announced in the feed, then cancels it', async ({ browser }) => {
    const hr = await staffLogin(browser, 'hr@wirky.test');
    await hr
      .getByRole('navigation', { name: 'Menu' })
      .getByRole('link', { name: /Events/ })
      .click();
    await expect(hr.getByText('Tech quiz: AI and cloud')).toBeVisible();
    await hr.getByRole('link', { name: /New event/ }).click();

    const title = pick([
      'Atelier sécurité informatique',
      'Petit-déjeuner d’équipe',
      'Atelier CV et LinkedIn',
      'Retours de mission autour d’un café',
    ]);
    const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await hr.getByLabel('Title (French)').fill(title);
    await hr.getByRole('textbox', { name: 'Date', exact: true }).fill(day);
    await hr.getByLabel('Start').fill('12:30');
    await hr.getByRole('textbox', { name: 'Place', exact: true }).fill('Salle Atlas');
    await hr.getByRole('spinbutton', { name: /^Places/ }).fill('10');
    await hr.getByRole('button', { name: 'Create the event' }).click();

    await expect(hr.getByRole('heading', { name: title })).toBeVisible();
    await expect(hr.getByText('0 / 10 places').first()).toBeVisible();
    await hr.getByRole('button', { name: 'Cancel the event' }).first().click();
    await hr.getByLabel('Reason shown to people').fill('Salle indisponible.');
    await hr.getByRole('dialog').getByRole('button', { name: 'Cancel the event' }).click();
    await expect(hr.getByText('Salle indisponible.')).toBeVisible();
  });
});

test.describe('Step 3 · back-office tombola', () => {
  test('HR prepares a draft and opens it: the draw is locked from then on', async ({ browser }) => {
    const hr = await staffLogin(browser, 'hr@wirky.test');
    await hr
      .getByRole('navigation', { name: 'Menu' })
      .getByRole('link', { name: /Tombola/ })
      .click();
    await expect(
      hr.getByText('Tombola de fin d’année').or(hr.getByText('End-of-year tombola')),
    ).toBeVisible();
    await hr.getByRole('link', { name: /New tombola/ }).click();

    const title = pick(['Tombola du printemps', 'Tombola de la rentrée', 'Tombola de l’été']);
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    await hr.getByRole('textbox', { name: 'Title (French)', exact: true }).fill(title);
    await hr.getByRole('textbox', { name: 'Entries close on', exact: true }).fill(day(20));
    await hr.getByRole('textbox', { name: 'Draw on', exact: true }).fill(day(21));
    await hr.getByRole('textbox', { name: 'Prize 1 (French)' }).fill('Une enceinte Bluetooth');
    await hr.getByRole('button', { name: 'Add a prize' }).click();
    await hr.getByRole('textbox', { name: 'Prize 2 (French)' }).fill('Deux places de cinéma');
    await hr.getByRole('button', { name: 'Save the draft' }).click();

    await expect(hr.getByRole('heading', { name: title })).toBeVisible();
    await expect(hr.getByText('Draft', { exact: true })).toBeVisible();
    await expect(hr.getByText('Set when the tombola opens')).toBeVisible();
    await hr.getByRole('button', { name: 'Open the tombola' }).click();
    await hr.getByRole('checkbox', { name: 'Announce it in the feed' }).uncheck();
    await hr.getByRole('dialog').getByRole('button', { name: 'Open the tombola' }).click();
    await expect(hr.getByText('Open', { exact: true })).toBeVisible();
    await expect(hr.getByText(/^[0-9a-f]{64}$/)).toBeVisible();
    await expect(hr.getByText('Hidden until the last prize is drawn')).toBeVisible();
  });
});

test.describe('Step 3 · back-office clubs', () => {
  test('HR sees members and matches, names a leader, creates a club and posts club news', async ({
    browser,
  }) => {
    const hr = await staffLogin(browser, 'hr@wirky.test');
    await hr.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: /Clubs/ }).click();
    await hr.getByRole('link', { name: 'Football club' }).click();
    await expect(hr.getByText('Members (3)')).toBeVisible();
    await expect(hr.getByRole('cell', { name: 'Omar Chraibi', exact: true })).toBeVisible();
    await expect(
      hr.getByRole('cell', { name: /^Match à cinq\s*5-a-side\s*Proposed by/ }),
    ).toBeVisible();
    await expect(hr.getByText(/Lisbon|Portugal/)).toHaveCount(0);
    // Salma becomes a leader, then goes back to member.
    await hr.getByRole('button', { name: 'Make leader · Salma Benali' }).click();
    await hr.getByRole('button', { name: 'Remove the role · Salma Benali' }).click();
    await expect(hr.getByRole('button', { name: 'Make leader · Salma Benali' })).toBeVisible();

    await hr.getByRole('link', { name: /Post club news/ }).click();
    const body = `Entraînement jeudi à ${frTime(randomTime(18, 21))} au terrain habituel. Pensez à vos crampons !`;
    await hr.getByRole('textbox', { name: 'Text', exact: true }).fill(body);
    await hr.getByRole('button', { name: /Publish/ }).click();
    await expect(hr.getByText(body)).toBeVisible();

    await hr.goto('/clubs');
    await hr.getByRole('button', { name: 'New club' }).click();
    const name = pick(['Club échecs', 'Club photo', 'Club randonnée', 'Club cuisine']);
    await hr.getByRole('textbox', { name: 'Name (French)', exact: true }).fill(name);
    await hr.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(hr.getByRole('heading', { name })).toBeVisible();
    await expect(hr.getByText('Nobody has joined yet.')).toBeVisible();
  });
});
