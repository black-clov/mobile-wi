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

/** "lundi 8 décembre" / "Monday 8 December". */
export function formatFullDate(iso: string) {
  return formatDay(iso, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Post time: "Aujourd'hui, 10:45", "Hier, 18:02" or "12 déc., 09:15". */
export function formatPostTime(
  isoDateTime: string,
  t: (k: string, o?: Record<string, unknown>) => string,
) {
  const d = new Date(isoDateTime);
  const time = new Intl.DateTimeFormat(intl(), { hour: '2-digit', minute: '2-digit' }).format(d);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86_400_000);
  if (diff === 0) return t('feed.today', { time });
  if (diff === 1) return t('feed.yesterday', { time });
  return `${new Intl.DateTimeFormat(intl(), { day: 'numeric', month: 'short' }).format(d)}, ${time}`;
}
