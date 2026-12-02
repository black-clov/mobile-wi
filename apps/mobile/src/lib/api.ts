import {
  createApiClient,
  unwrap,
  ApiError,
  type components,
  type operations,
} from '@wirky/api-client';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import i18n, { currentLocale } from '@/i18n';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const isWeb = Platform.OS === 'web';
const REFRESH_KEY = 'wirky.refresh';

/** Access token lives in memory only. Web: refresh token in an httpOnly cookie. Native: SecureStore. */
let accessToken: string | null = null;
let refreshing: Promise<LoginResult | null> | null = null;
let onSignedOut: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function onSessionLost(cb: () => void) {
  onSignedOut = cb;
}

export async function saveRefreshToken(token: string | undefined | null) {
  if (isWeb) return;
  if (token) await SecureStore.setItemAsync(REFRESH_KEY, token);
  else await SecureStore.deleteItemAsync(REFRESH_KEY);
}

async function readRefreshToken(): Promise<string | null> {
  return isWeb ? null : SecureStore.getItemAsync(REFRESH_KEY);
}

export type LoginResult = operations['Auth_login']['responses'][200]['content']['application/json'];

/** Single-flight refresh, shared by every request that hit a 401. */
export function refreshSession(): Promise<LoginResult | null> {
  const run = async (): Promise<LoginResult | null> => {
    const stored = await readRefreshToken();
    if (!isWeb && !stored) return null;
    const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(isWeb ? { 'X-Client': 'app' } : {}) },
      body: JSON.stringify(stored ? { refreshToken: stored } : {}),
    });
    if (!res.ok) {
      setAccessToken(null);
      await saveRefreshToken(null);
      return null;
    }
    const body = (await res.json()) as LoginResult;
    setAccessToken(body.accessToken ?? null);
    await saveRefreshToken(body.refreshToken);
    return body;
  };
  if (!refreshing) {
    refreshing = run().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export const api = createApiClient({
  baseUrl: API_URL,
  client: isWeb ? 'app' : undefined,
  getAccessToken: () => accessToken,
  getLocale: currentLocale,
  refresh: async () => {
    const r = await refreshSession();
    if (!r) onSignedOut?.();
    return r?.accessToken ?? null;
  },
});

export { unwrap, ApiError };
export type Schemas = components['schemas'];
export type Op<K extends keyof operations> = operations[K];
type OkResponse<K extends keyof operations> = operations[K]['responses'] extends {
  200: { content: { 'application/json': infer T } };
}
  ? T
  : operations[K]['responses'] extends { 201: { content: { 'application/json': infer T } } }
    ? T
    : unknown;
export type Res<K extends keyof operations> = OkResponse<K>;

/** User-facing message for an error (API problem title, or a generic text). */
export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    // The API writes its messages in English: show them in the user's language through the code.
    const code =
      err.problem.code?.startsWith('refresh_') || err.problem.code === 'token_expired'
        ? 'session_expired'
        : (err.problem.code ??
          (err.problem.status === 404
            ? 'not_found'
            : err.problem.status === 403
              ? 'forbidden'
              : undefined));
    if (code && i18n.exists(`errors.${code}`)) return i18n.t(`errors.${code}`);
    if (currentLocale() === 'en') {
      const field = err.problem.errors?.[0];
      if (err.problem.title === 'Validation failed' && field) return field.message;
      return err.problem.detail ? `${err.problem.title} ${err.problem.detail}` : err.problem.title;
    }
    return fallback;
  }
  // No answer from the server (offline, server down): a message of its own, not "wrong input".
  if (err instanceof TypeError) return i18n.t('common.network');
  return fallback;
}

export function authHeaders(): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}
