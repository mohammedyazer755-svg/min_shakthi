import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { LoginResponseSchema, type AuthUser, type LoginResponse } from '@minsakthi/contracts';
import { API_BASE } from '../api';

interface AuthContextType {
  user: AuthUser | null;
  accessToken: string | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';
  error: string | null;
  login: (username: string, pass: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

class RetryableRefreshError extends Error {}

let refreshInFlight: Promise<LoginResponse> | undefined;
function refreshSession(): Promise<LoginResponse> {
  refreshInFlight ??= (async () => {
    const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include' })
      .catch(() => { throw new RetryableRefreshError('Unable to connect'); });
    if (response.status >= 500) throw new RetryableRefreshError('Session service unavailable');
    if (!response.ok) throw new Error('Session expired');
    return LoginResponseSchema.parse(await response.json());
  })().finally(() => { refreshInFlight = undefined; });
  return refreshInFlight;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const [error, setError] = useState<string | null>(null);

  const operation = useRef(0);
  const clearError = useCallback(() => setError(null), []);

  // Silent refresh on mount
  useEffect(() => {
    let mounted = true;
    const id = operation.current;

    async function silentRefresh() {
      try {
        const data = await refreshSession();
        if (mounted && id === operation.current) {
          setAccessToken(data.accessToken);
          setUser(data.user);
          setStatus('authenticated');
        }
      } catch {
        if (mounted && id === operation.current) {
          setStatus('unauthenticated');
        }
      }
    }

    silentRefresh();

    return () => {
      mounted = false;
    };
  }, []);

  // Refresh the short-lived token before expiry; keep bearer tokens in memory.
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const id = operation.current;
    async function refresh() {
      if (!active || id !== operation.current) return;
      try {
        const data = await refreshSession();
        if (active && id === operation.current) { setAccessToken(data.accessToken); setUser(data.user); }
      } catch (error) {
        if (!active || id !== operation.current) return;
        if (error instanceof RetryableRefreshError) {
          timer = setTimeout(refresh, 5000);
          return;
        }
        setAccessToken(null);
        setUser(null);
        setStatus('unauthenticated');
      }
    }
    let timer = setTimeout(refresh, 4 * 60 * 1000);
    return () => { active = false; clearTimeout(timer); };
  },[accessToken]);

  const login = useCallback(async (username: string, password: string): Promise<boolean> => {
    const id = ++operation.current;
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || 'Sign-in is temporarily unavailable.');
      const data = LoginResponseSchema.safeParse(body);
      if (!data.success) throw new Error('The server did not return a sign-in session.');
      if (id !== operation.current) return false;
      setAccessToken(data.data.accessToken);
      setUser(data.data.user);
      setStatus('authenticated');
      return true;
    } catch (err) {
      if (id === operation.current) setError(err instanceof Error ? err.message : 'Unable to connect.');
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    ++operation.current;
    try {
      await refreshInFlight?.catch(() => undefined);
      await fetch(`${API_BASE}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        status,
        error,
        login,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextType | null {
  const ctx = useContext(AuthContext);
  return ctx ?? null;
}
