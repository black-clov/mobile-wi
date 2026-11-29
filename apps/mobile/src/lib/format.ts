import { parseISODate } from '@wirky/shared';
import { currentLocale } from '@/i18n';

const intl = () => (currentLocale() === 'fr' ? 'fr-FR' : 'en-GB');

/** "Mon 8 Dec" for a calendar date (UTC, no time-zone shift). */
export function formatDay(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
) {
  return new Intl.DateTimeFormat(intl(), { timeZone: 'UTC', ...opts }).format(parseISODate(iso));
}

export function formatDate(iso: string) {
  return formatDay(iso, { day: 'numeric', month: 'short' });
}

export function formatLongDate(iso: string) {
  return formatDay(iso, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatDateTime(isoDateTime: string) {
  return new Intl.DateTimeFormat(intl(), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(isoDateTime),
  );
}

/** Range label like "8–12 Dec" or "29 Dec – 2 Jan". */
export function formatRange(start: string, end: string) {
  const s = parseISODate(start);
  const e = parseISODate(end);
  const month = (d: Date) =>
    new Intl.DateTimeFormat(intl(), { timeZone: 'UTC', month: 'short' }).format(d);
  if (s.getUTCMonth() === e.getUTCMonth()) return `${s.getUTCDate()}–${e.getUTCDate()} ${month(e)}`;
  return `${s.getUTCDate()} ${month(s)} – ${e.getUTCDate()} ${month(e)}`;
}

export function formatMonth(iso: string) {
  return formatDay(iso, { month: 'long', year: 'numeric' });
}

/** "Today" or "2 d" style relative label for notifications. */
export function relativeDays(
  isoDateTime: string,
  t: (k: string, o?: Record<string, unknown>) => string,
) {
  const days = Math.floor((Date.now() - new Date(isoDateTime).getTime()) / 86_400_000);
  return days <= 0 ? t('common.today') : t('common.daysAgo', { count: days });
}

export function weekdayKey(iso: string): 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun' {
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[
    parseISODate(iso).getUTCDay()
  ]!;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function formatNumber(n: number) {
  return new Intl.NumberFormat(intl(), { maximumFractionDigits: 1 }).format(n);
}
