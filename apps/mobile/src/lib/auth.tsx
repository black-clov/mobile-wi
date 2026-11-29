import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import { setLocale } from '@/i18n';
import {
  api,
  onSessionLost,
  refreshSession,
  saveRefreshToken,
  setAccessToken,
  unwrap,
  type LoginResult,
} from './api';

export type SessionUser = NonNullable<LoginResult['user']>;

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  user: SessionUser | null;
  /** Applies a login/verify/invitation result. Returns the result for 2FA handling. */
  apply: (result: LoginResult) => Promise<LoginResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const queryClient = useQueryClient();

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('signedOut');
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    onSessionLost(clear);
    // Restore the session silently on start (cookie on web, SecureStore on native).
    void refreshSession()
      .then(async (r) => {
        if (r?.user) {
          setUser(r.user);
          await setLocale(r.user.locale);
          setStatus('signedIn');
        } else setStatus('signedOut');
      })
      .catch(() => setStatus('signedOut'));
  }, [clear]);

  const apply = useCallback(async (result: LoginResult) => {
    if (result.status === 'ok' && result.user) {
      setAccessToken(result.accessToken ?? null);
      await saveRefreshToken(result.refreshToken);
      setUser(result.user);
      await setLocale(result.user.locale);
      setStatus('signedIn');
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await unwrap(api.POST('/api/v1/auth/logout', { body: {} }));
    } catch {
      // Signing out locally is enough if the network is down.
    }
    await saveRefreshToken(null);
    clear();
  }, [clear]);

  const value = useMemo(() => ({ status, user, apply, signOut }), [status, user, apply, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

export const isWeb = Platform.OS === 'web';
