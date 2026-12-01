import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { currentLocale } from '@/i18n';
import { api, unwrap, type Res } from './api';

export type MyTombola = NonNullable<Res<'MyTombola_current'>['tombola']>;
export type TombolaPrize = MyTombola['prizes'][number];

export const tombolaKey = ['tombola'] as const;

/** Step 3 · screen 10: the current tombola for this person, or null. */
export function useMyTombola() {
  return useQuery({
    queryKey: [...tombolaKey, currentLocale()],
    queryFn: async () => (await unwrap(api.GET('/api/v1/me/tombola'))).tombola,
  });
}

export const enterTombola = (id: string) =>
  unwrap(api.PUT('/api/v1/me/tombola/{id}/ticket', { params: { path: { id } } }));

export const answerConsent = (id: string, prizeId: string, announce: boolean) =>
  unwrap(
    api.PUT('/api/v1/me/tombola/{id}/prizes/{prizeId}/consent', {
      params: { path: { id, prizeId } },
      body: { announce },
    }),
  );

/** Time left until `target`, refreshed every 30 seconds (days, hours, minutes). */
export function useCountdown(target: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!target) return null;
  const ms = Math.max(0, Date.parse(target) - now);
  const minutes = Math.floor(ms / 60_000);
  return {
    done: ms === 0,
    days: Math.floor(minutes / 1440),
    hours: Math.floor((minutes % 1440) / 60),
    minutes: minutes % 60,
  };
}
