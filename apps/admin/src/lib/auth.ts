'use client';

import { useSyncExternalStore } from 'react';
import { can, type Perm } from './roles';
import { sessionStore, type SessionState } from './session';

export function useSession(): SessionState {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.getServer);
}

/** Permission check for the signed-in user (UI only; the API enforces). */
export function useCan(): (perm: Perm) => boolean {
  const { user } = useSession();
  return (perm) => can(user?.roles, perm);
}
