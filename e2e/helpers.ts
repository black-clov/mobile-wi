import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Wirky!2026demo';
export const TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
export const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/** Signs in on the PWA and accepts the privacy notice if shown. */
export async function appLogin(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').first().fill(email);
  await page
    .getByLabel(/^(Password|Mot de passe)$/)
    .first()
    .fill(PASSWORD);
  await page.getByRole('button', { name: /^(Sign in|Se connecter)$/ }).click();
  const privacy = page.getByRole('button', { name: /accept/i });
  const home = page.getByRole('tab', { name: /Home|Accueil/ });
  await expect(privacy.or(home).first()).toBeVisible();
  if (await privacy.isVisible()) await privacy.click();
  await expect(home.first()).toBeVisible();
}

interface MailSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
  Created: string;
}

/** Waits for the newest email to `to` whose subject matches, and returns its HTML. */
export async function waitForMail(to: string, subject: RegExp, after: Date): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=20`,
    );
    const body = (await res.json()) as { messages: MailSummary[] };
    const hit = body.messages.find((m) => subject.test(m.Subject) && new Date(m.Created) >= after);
    if (hit) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${hit.ID}`)).json()) as {
        HTML: string;
      };
      return msg.HTML;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email "${subject}" to ${to}`);
}

export function linkFrom(html: string, pattern: RegExp): string {
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'));
  const link = links.find((l) => pattern.test(l));
  if (!link) throw new Error(`No link matching ${pattern}`);
  return link;
}
