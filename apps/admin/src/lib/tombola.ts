import { useQuery } from '@tanstack/react-query';
import type { Tone } from '@/components/ui/badge';
import { client, unwrap } from './api';

export const tombolasKey = ['tombolas'] as const;
export const tombolaKey = (id: string) => ['tombolas', 'detail', id] as const;

/** Step 3 · tombola in the back-office (HR and super admins). */
export function useTombolas() {
  return useQuery({
    queryKey: [...tombolasKey, 'list'],
    queryFn: () => unwrap(client.GET('/api/v1/admin/tombolas')),
  });
}

export function useTombola(id: string) {
  return useQuery({
    queryKey: tombolaKey(id),
    queryFn: () => unwrap(client.GET('/api/v1/admin/tombolas/{id}', { params: { path: { id } } })),
  });
}

export type AdminTombola = NonNullable<ReturnType<typeof useTombola>['data']>;
export type TombolaStatus = AdminTombola['status'];

export const TOMBOLA_STATUS_TONE: Record<TombolaStatus, Tone> = {
  draft: 'neutral',
  open: 'success',
  closed: 'warning',
  drawn: 'info',
};
