import { useQuery } from '@tanstack/react-query';
import type { Locale } from '@/i18n';
import { client, unwrap } from './api';

export const eventsKey = ['events'] as const;
export const eventKey = (id: string) => ['events', 'detail', id] as const;

/** Step 3 · events in the back-office (every staff member reads, HR manages). */
export function useEvents(when: 'upcoming' | 'past') {
  return useQuery({
    queryKey: [...eventsKey, 'list', when],
    queryFn: () => unwrap(client.GET('/api/v1/admin/events', { params: { query: { when } } })),
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: eventKey(id),
    queryFn: () => unwrap(client.GET('/api/v1/admin/events/{id}', { params: { path: { id } } })),
  });
}

export type AdminEvent = NonNullable<ReturnType<typeof useEvent>['data']>;

const tag = (l: Locale) => (l === 'fr' ? 'fr-FR' : 'en-GB');

/** "jeu. 10 déc. 2026 · 18:30 – 21:00" in the event's time zone. */
export function fmtEventWhen(
  e: { startsAt: string; endsAt: string | null; timeZone: string },
  locale: Locale,
): string {
  const day = new Intl.DateTimeFormat(tag(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: e.timeZone,
  }).format(new Date(e.startsAt));
  const time = (v: string) =>
    new Intl.DateTimeFormat(tag(locale), {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: e.timeZone,
    }).format(new Date(v));
  return `${day} · ${time(e.startsAt)}${e.endsAt ? ` – ${time(e.endsAt)}` : ''}`;
}
