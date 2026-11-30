import { useQuery } from '@tanstack/react-query';
import { client, unwrap } from './api';

export const inboxQueryKey = ['conversations'] as const;

/** Staff inbox of HR threads (also feeds the unread badge in the navigation). */
export function useInbox(refetchInterval: number, enabled = true) {
  return useQuery({
    queryKey: inboxQueryKey,
    queryFn: () => unwrap(client.GET('/api/v1/admin/conversations')),
    refetchInterval,
    enabled,
  });
}
