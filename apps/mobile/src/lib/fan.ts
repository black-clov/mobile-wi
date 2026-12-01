import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { currentLocale } from '@/i18n';
import { api, unwrap, type Res } from './api';
import { feedKey } from './community';

export type Club = Res<'MyClubs_list'>[number];
export type Colleague = Res<'Colleagues_search'>[number];

export const clubsKey = ['clubs'] as const;

/** Step 3 · screen 11: the clubs of the person's entity. */
export function useClubs() {
  return useQuery({
    queryKey: [...clubsKey, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/clubs')),
  });
}

export const joinClub = (id: string) =>
  unwrap(api.PUT('/api/v1/me/clubs/{id}/membership', { params: { path: { id } } }));
export const leaveClub = (id: string) =>
  unwrap(api.DELETE('/api/v1/me/clubs/{id}/membership', { params: { path: { id } } }));

/** The latest posts of one kind for the fan space (kudos, club news). */
export function useWall(kind: 'kudos' | 'club', limit = 5) {
  return useQuery({
    queryKey: [...feedKey, 'wall', kind, limit, currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/feed', { params: { query: { kind, limit } } })),
  });
}

/** Colleague search for kudos (two letters at least, debounced). */
export function useColleagues(search: string) {
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);
  return useQuery({
    queryKey: ['colleagues', debounced],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/colleagues', { params: { query: { search: debounced } } })),
    enabled: debounced.length >= 2,
  });
}

export const sendKudos = (body: {
  colleagueId: string;
  kind: 'thanks' | 'well_done' | 'teamwork' | 'helping_hand';
  body: string;
}) => unwrap(api.POST('/api/v1/feed/kudos', { body }));

export const deleteKudos = (id: string) =>
  unwrap(api.DELETE('/api/v1/feed/{id}', { params: { path: { id } } }));
