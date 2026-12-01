import { useQuery } from '@tanstack/react-query';
import { client, unwrap } from './api';

export const clubsKey = ['clubs'] as const;

/** Step 3 · clubs in the back-office. */
export function useClubs() {
  return useQuery({
    queryKey: [...clubsKey, 'list'],
    queryFn: () => unwrap(client.GET('/api/v1/admin/clubs')),
  });
}

export function useClub(id: string) {
  return useQuery({
    queryKey: [...clubsKey, 'detail', id],
    queryFn: () => unwrap(client.GET('/api/v1/admin/clubs/{id}', { params: { path: { id } } })),
  });
}

export type AdminClub = NonNullable<ReturnType<typeof useClubs>['data']>[number];
