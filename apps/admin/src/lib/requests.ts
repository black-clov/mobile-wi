import { useQuery } from '@tanstack/react-query';
import type { RequestCategory, RequestStatus } from '@wirky/shared';
import type { Tone } from '@/components/ui/badge';
import { client, unwrap } from './api';

export const REQUEST_STATUS_TONE: Record<RequestStatus, Tone> = {
  open: 'warning',
  done: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

export interface RequestFilters {
  status?: RequestStatus;
  category?: RequestCategory;
  mine?: boolean;
}

export const requestsKey = ['requests'] as const;
export const requestKey = (id: string) => ['requests', 'detail', id] as const;

/** Step 2 · the staff request queue (also feeds the open-count badge in the navigation). */
export function useRequestQueue(filters: RequestFilters, refetchInterval?: number, enabled = true) {
  return useQuery({
    queryKey: [...requestsKey, 'list', filters],
    queryFn: () => unwrap(client.GET('/api/v1/admin/requests', { params: { query: filters } })),
    refetchInterval,
    enabled,
  });
}
