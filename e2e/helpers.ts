import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Wirky!2026demo';
export const TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
export const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';
export const API = process.env.E2E_API_URL ?? 'http://localhost:3000';
/** Timesheets are parked (Boond runs them, ADR 0010); their tests run only when the feature is on. */
export const TIMESHEETS_ON = process.env.EXPO_PUBLIC_FEATURE_TIMESHEETS === 'true';

/**
 * The app is French by default. Tests that read English labels first set the user's language through
 * the API (the app applies the profile language at sign-in).
 */
export async function setUserLocale(email: string, locale: 'fr' | 'en') {
  const login = await fetch(`${API}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const { accessToken } = (await login.json()) as { accessToken?: string };
  if (!accessToken) throw new Error(`Cannot sign in ${email} to set the locale`);
  await fetch(`${API}/api/v1/me`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ locale }),
  });
}

/** Signs in on the PWA and accepts the privacy notice if shown. */
export async function appLogin(page: Page, email: string, locale: 'fr' | 'en' = 'en') {
  await setUserLocale(email, locale);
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

/** Picks one item at random. */
export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/**
 * A random clock time ("18:40"). Tests write realistic content (the demo data must look real to WIRKY)
 * instead of "e2e 1796…" tags; the random time keeps each run's text different from the previous ones.
 */
export function randomTime(fromHour = 8, toHour = 20): string {
  const h = fromHour + Math.floor(Math.random() * (toHour - fromHour));
  return `${String(h).padStart(2, '0')}:${pick(['05', '10', '15', '20', '25', '35', '40', '45', '50', '55'])}`;
}

/** "18h40", the way French texts write a time. */
export const frTime = (time: string) => time.replace(':', 'h');
