import type { Locale } from '@/i18n';

const tag = (l: Locale) => (l === 'fr' ? 'fr-FR' : 'en-GB');

/** Calendar dates ("YYYY-MM-DD") are shown in UTC so they never shift by a day. */
export function fmtDate(
  value: string | null | undefined,
  locale: Locale,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (!value) return '—';
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(isDateOnly ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(tag(locale), {
    ...opts,
    ...(isDateOnly ? { timeZone: 'UTC' } : {}),
  }).format(d);
}

export function fmtDateTime(value: string | null | undefined, locale: Locale): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(tag(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

/** Short time of a message: today shows the hour, older ones the date. */
export function fmtMessageTime(value: string, locale: Locale): string {
  const d = new Date(value);
  const sameDay = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(
    tag(locale),
    sameDay
      ? { timeStyle: 'short' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
  ).format(d);
}

export function fmtWeekday(value: string, locale: Locale): string {
  return fmtDate(value, locale, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtNumber(value: number | null | undefined, locale: Locale, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(value);
}

/** Money is stored in minor units plus an ISO currency (section 8). */
export function fmtMoney(
  minor: number | null | undefined,
  currency: string,
  locale: Locale,
): string {
  if (minor === null || minor === undefined) return '—';
  return new Intl.NumberFormat(tag(locale), { style: 'currency', currency }).format(minor / 100);
}

export function fmtMonth(period: string, locale: Locale): string {
  return fmtDate(`${period}-01`, locale, { month: 'long', year: 'numeric' });
}

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}
