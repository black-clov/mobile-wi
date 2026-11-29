/**
 * Session state for the back-office.
 * The access token lives in memory only (never localStorage). The refresh token is an httpOnly
 * cookie (wirky_rt_admin) set by the API, so a page reload restores the session with a silent refresh.
 */
import type { RoleCode } from '@wirky/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface SessionUser {
  id: string;
  email: string;
  locale: 'fr' | 'en';
  roles: RoleCode[];
  personId: string | null;
  firstName: string;
  lastName: string;
  isStaff: boolean;
}

export interface SessionState {
  status: 'loading' | 'signed_in' | 'signed_out';
  user: SessionUser | null;
}

let accessToken: string | null = null;
let state: SessionState = { status: 'loading', user: null };
const listeners = new Set<() => void>();
let refreshing: Promise<string | null> | null = null;

function emit() {
  for (const l of listeners) l();
}

const SERVER_SNAPSHOT: SessionState = { status: 'loading', user: null };

export const sessionStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,
  // Must return the same object every time (useSyncExternalStore requirement).
  getServer: (): SessionState => SERVER_SNAPSHOT,
};

export const getAccessToken = () => accessToken;

export function setSession(token: string, user: SessionUser) {
  accessToken = token;
  state = { status: 'signed_in', user };
  emit();
}

export function clearSession() {
  accessToken = null;
  state = { status: 'signed_out', user: null };
  emit();
}

/** Single-flight refresh: concurrent 401s share one call. Returns the new access token or null. */
export function refreshSession(): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Client': 'admin' },
          body: '{}',
        });
        if (!res.ok) {
          clearSession();
          return null;
        }
        const body = (await res.json()) as { accessToken?: string; user?: SessionUser };
        if (!body.accessToken || !body.user) {
          clearSession();
          return null;
        }
        setSession(body.accessToken, body.user);
        return body.accessToken;
      } catch {
        clearSession();
        return null;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

export async function logout() {
  try {
    await fetch(`${API_URL}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Client': 'admin' },
      body: '{}',
    });
  } finally {
    clearSession();
  }
}
