import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  apiFetch,
  refreshAuthSession,
  setAccessToken,
  subscribeSessionRefresh,
} from './client';
import type { AuthSessionResponse, AuthUserDto } from './types';

export interface AuthContextValue {
  user: AuthUserDto | null;
  isLoading: boolean;
  setSession: (user: AuthUserDto, accessToken: string) => void;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const initialBootstrapRef = useRef<Promise<AuthSessionResponse | null> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeSessionRefresh((session) => {
      setUser(session?.user ?? null);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!initialBootstrapRef.current) {
      initialBootstrapRef.current = refreshAuthSession();
    }

    initialBootstrapRef.current
      .then((session) => {
        if (!cancelled) {
          setUser(session?.user ?? null);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setSession = useCallback((nextUser: AuthUserDto, accessToken: string) => {
    setAccessToken(accessToken);
    setUser(nextUser);
    setIsLoading(false);
  }, []);

  const refreshSession = useCallback(async () => {
    initialBootstrapRef.current = null;
    const session = await refreshAuthSession();
    setUser(session?.user ?? null);
    setIsLoading(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch<{ ok: boolean }>('/api/v1/auth/logout', {
        method: 'POST',
        skipRefresh: true,
      });
    } catch {
      // Always clear local session even if server logout fails.
    } finally {
      initialBootstrapRef.current = null;
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      setSession,
      logout,
      refreshSession,
    }),
    [user, isLoading, setSession, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
