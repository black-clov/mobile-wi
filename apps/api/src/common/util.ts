import { NotFoundException } from '@nestjs/common';
import { parseISODate, toISODate, type ISODate } from '@wirky/shared';

/** Prisma returns `@db.Date` columns as Date at UTC midnight. */
export const iso = (d: Date): ISODate => toISODate(d);
export const isoOrNull = (d: Date | null | undefined): ISODate | null => (d ? toISODate(d) : null);
export const dbDate = (d: ISODate): Date => parseISODate(d);

/** SE-03 / section 13: another user's record must look like it does not exist. */
export function notFound(what = 'Resource'): NotFoundException {
  return new NotFoundException({ title: `${what} not found` });
}

export function fullName(p: { firstName: string; lastName: string } | null | undefined): string {
  return p ? `${p.firstName} ${p.lastName}`.trim() : '';
}

/** Cursor pagination over UUID-keyed rows ordered by a stable key: response {data, nextCursor}. */
export function page<T extends { id: string }>(
  rows: T[],
  limit: number,
): { data: T[]; nextCursor: string | null } {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
}

export function formatPeriod(start: ISODate, end: ISODate, locale: 'fr' | 'en'): string {
  const fmt = (d: ISODate, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      timeZone: 'UTC',
      ...opts,
    }).format(parseISODate(d));
  if (
    start.slice(0, 7) === end.slice(0, 7) &&
    start.endsWith('-01') &&
    Number(end.slice(8)) >= 28
  ) {
    return fmt(start, { month: 'long', year: 'numeric' });
  }
  return `${fmt(start, { day: 'numeric', month: 'short' })} – ${fmt(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/**
 * Presigned URL of a person's profile photo, or null. Infected files are never shown; a photo still
 * being scanned is shown (it passed the type check, and scans finish within seconds).
 */
export async function personPhotoUrl(
  storage: { presignGet: (key: string) => Promise<string> },
  photo: { storageKey: string; scanStatus: string } | null | undefined,
): Promise<string | null> {
  if (!photo || photo.scanStatus === 'infected') return null;
  return storage.presignGet(photo.storageKey);
}
