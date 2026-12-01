import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  Cake,
  Lightbulb,
  PartyPopper,
  Trophy,
  Utensils,
  type LucideIcon,
} from '@/components/icons';
import { currentLocale } from '@/i18n';
import { api, unwrap, type Res } from './api';

export type MyEvent = Res<'MyEvents_get'>;
export type EventCategory = MyEvent['category'];

export const myEventsKey = ['events'] as const;
export const eventKey = (id: string) => ['events', 'detail', id] as const;

export const EVENT_ICONS: Record<EventCategory, LucideIcon> = {
  celebration: Cake,
  afterwork: PartyPopper,
  learning: Lightbulb,
  meal: Utensils,
  sport: Trophy,
  other: CalendarDays,
};

/** Step 3 · screen 9: WIRKY events for the person's entity (titles in their language). */
export function useMyEvents(when: 'upcoming' | 'past') {
  return useQuery({
    queryKey: [...myEventsKey, when, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/events', { params: { query: { when } } })),
  });
}

export function useMyEvent(id: string) {
  return useQuery({
    queryKey: [...eventKey(id), currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/events/{id}', { params: { path: { id } } })),
  });
}

export const registerForEvent = (id: string) =>
  unwrap(api.PUT('/api/v1/me/events/{id}/registration', { params: { path: { id } } }));
export const leaveEvent = (id: string) =>
  unwrap(api.DELETE('/api/v1/me/events/{id}/registration', { params: { path: { id } } }));

const intl = () => (currentLocale() === 'fr' ? 'fr-FR' : 'en-GB');

/** Day and month for the date tile ("10" · "déc."), in the event's time zone. */
export function eventDateTile(e: Pick<MyEvent, 'startsAt' | 'timeZone'>) {
  const d = new Date(e.startsAt);
  const part = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intl(), { timeZone: e.timeZone, ...opts }).format(d);
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }).replace('.', '') };
}

/** "jeu. 10 déc. · 18:30 – 21:00" in the event's time zone. */
export function eventWhen(e: Pick<MyEvent, 'startsAt' | 'endsAt' | 'timeZone'>) {
  const fmt = (v: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intl(), { timeZone: e.timeZone, ...opts }).format(new Date(v));
  const day = fmt(e.startsAt, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = (v: string) => fmt(v, { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time(e.startsAt)}${e.endsAt ? ` – ${time(e.endsAt)}` : ''}`;
}

/** The pill shown on an event: my place, else whether people can still register. */
export function eventStatus(
  e: Pick<MyEvent, 'my' | 'waitlistPosition' | 'cancelled' | 'registration' | 'spotsLeft' | 'past'>,
  t: (k: string, o?: Record<string, unknown>) => string,
): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'info' } | null {
  if (e.cancelled) return { label: t('events.cancelled'), tone: 'danger' };
  if (e.my === 'going')
    return { label: t(e.past ? 'events.went' : 'events.going'), tone: 'success' };
  if (e.my === 'waitlist')
    return { label: t('events.waitlist', { position: e.waitlistPosition }), tone: 'warning' };
  if (e.past) return null;
  if (e.registration !== 'open') return { label: t('events.closed'), tone: 'neutral' };
  if (e.spotsLeft === 0) return { label: t('events.full'), tone: 'neutral' };
  if (e.spotsLeft !== null && e.spotsLeft <= 5)
    return { label: t('events.spotsLeft', { count: e.spotsLeft }), tone: 'info' };
  return null;
}
