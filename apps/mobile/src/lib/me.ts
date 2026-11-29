import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from './api';
import { useAuth } from './auth';

export const meKey = ['me'] as const;

/** GET /me: profile, privacy acceptance state, notification preferences. */
export function useMe() {
  const { status } = useAuth();
  return useQuery({
    queryKey: meKey,
    queryFn: () => unwrap(api.GET('/api/v1/me')),
    enabled: status === 'signedIn',
  });
}
