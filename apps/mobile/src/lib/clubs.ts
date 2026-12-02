import { useQuery } from '@tanstack/react-query';
import { zonedTimeToInstant } from '@wirky/shared';
import { currentLocale } from '@/i18n';
import { api, unwrap, type Res } from './api';
import { feedKey } from './community';
import { qaBug } from './qa';

export type Club = Res<'MyClubs_list'>[number];
export type ClubDetail = Res<'MyClubs_get'>;
export type Meetup = ClubDetail['meetups'][number];

export const clubsKey = ['clubs'] as const;

/** V1 clubs run in Casablanca (ADR 0014): matches and sessions are entered and shown in its time. */
export const CLUB_TIME_ZONE = 'Africa/Casablanca';

/** Step 3 · screen 11: the clubs the person can join, with their next match or session. */
export function useClubs() {
  return useQuery({
    queryKey: [...clubsKey, 'list', currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/clubs')),
  });
}

/** One club: members see its matches and sessions and who is coming. */
export function useClub(id: string) {
  return useQuery({
    queryKey: [...clubsKey, 'detail', id, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/clubs/{id}', { params: { path: { id } } })),
    enabled: !!id,
  });
}

export const joinClub = (id: string) =>
  unwrap(api.PUT('/api/v1/me/clubs/{id}/membership', { params: { path: { id } } }));
export const leaveClub = (id: string) =>
  unwrap(api.DELETE('/api/v1/me/clubs/{id}/membership', { params: { path: { id } } }));

export const answerMeetup = (clubId: string, meetupId: string, answer: 'yes' | 'no') =>
  unwrap(
    api.PUT('/api/v1/me/clubs/{id}/meetups/{meetupId}/answer', {
      params: { path: { id: clubId, meetupId } },
      body: { answer },
    }),
  );

export const cancelMeetup = (clubId: string, meetupId: string, reason: string) =>
  unwrap(
    api.POST('/api/v1/me/clubs/{id}/meetups/{meetupId}/cancel', {
      params: { path: { id: clubId, meetupId } },
      body: { reason },
    }),
  );

export type MeetupForm = {
  title: string;
  date: string;
  time: string;
  place: string;
  mapUrl: string;
  /** Players per team for a match (5 = five-a-side); empty for a session without teams. */
  playersPerTeam: string;
  capacity: string;
  notes: string;
};

/** Turns the leader's form (Casablanca date and time) into the API body; null if the date is invalid. */
export function meetupBody(f: MeetupForm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date.trim()) || !/^\d{1,2}:\d{2}$/.test(f.time.trim()))
    return null;
  const time = f.time.trim().padStart(5, '0');
  const typed = zonedTimeToInstant(f.date.trim(), time, CLUB_TIME_ZONE);
  // QA tricky T7: the match is saved one hour later than the time typed.
  const startsAt = qaBug('tricky') ? new Date(typed.getTime() + 3_600_000) : typed;
  if (Number.isNaN(startsAt.getTime())) return null;
  const int = (v: string) => (v.trim() ? Number(v.trim().replace(',', '.')) : null);
  return {
    title: f.title.trim(),
    startsAt: startsAt.toISOString(),
    place: f.place.trim(),
    mapUrl: f.mapUrl.trim() || null,
    playersPerTeam: int(f.playersPerTeam),
    capacity: int(f.playersPerTeam) ? null : int(f.capacity),
    notes: f.notes.trim() || null,
  };
}

export const createMeetup = (clubId: string, body: NonNullable<ReturnType<typeof meetupBody>>) =>
  unwrap(api.POST('/api/v1/me/clubs/{id}/meetups', { params: { path: { id: clubId } }, body }));

export const postClubNews = (clubId: string, body: { title?: string | null; body: string }) =>
  unwrap(api.POST('/api/v1/me/clubs/{id}/posts', { params: { path: { id: clubId } }, body }));

export const deleteClubPost = (id: string) =>
  unwrap(api.DELETE('/api/v1/feed/{id}', { params: { path: { id } } }));

/** The latest club news for the clubs screen. */
export function useClubNews(limit = 3, clubId?: string) {
  return useQuery({
    queryKey: [...feedKey, 'wall', 'club', clubId ?? 'all', limit, currentLocale()],
    queryFn: () =>
      unwrap(api.GET('/api/v1/feed', { params: { query: { kind: 'club', limit, clubId } } })),
  });
}

/** "jeu. 3 déc. · 20:00" in Casablanca time. */
export function meetupWhen(iso: string) {
  return new Intl.DateTimeFormat(currentLocale() === 'fr' ? 'fr-FR' : 'en-GB', {
    timeZone: CLUB_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
