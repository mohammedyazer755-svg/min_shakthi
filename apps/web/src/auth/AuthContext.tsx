import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { AuthUser, LoginResponse, OtpChallengeResponse, RegisterRequest } from '@minsakthi/contracts';
import { API_BASE } from '../api';

interface AuthContextType {
  user: AuthUser | null;
  accessToken: string | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';
  error: string | null;
  login: (email: string, pass: string) => Promise<boolean>;
  challenge: OtpChallengeResponse | null;
  pendingApproval: boolean;
  register: (data: RegisterRequest) => Promise<boolean>;
  verifyOtp: (code: string, onVerified?: () => void) => Promise<'authenticated' | 'pending' | false>;
  resendOtp: () => Promise<boolean>;
  cancelChallenge: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const [error, setError] = useState<string | null>(null);

  const [challenge, setChallenge] = useState<OtpChallengeResponse | null>(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  const operation = useRef(0);
  const clearError = useCallback(() => setError(null), []);

  // Silent refresh on mount
  useEffect(() => {
    let mounted = true;
    const id = operation.current;

    async function silentRefresh() {
      try {
        const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });

        if (res.ok) {
          const data = (await res.json()) as LoginResponse;
          if (mounted && id === operation.current) {
            setAccessToken(data.accessToken);
            setUser(data.user);
            setStatus('authenticated');
          }
        } else {
          if (mounted && id === operation.current) {
            setStatus('unauthenticated');
          }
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
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${API_BASE}/api/v1/auth/refresh`,{ method:'POST',credentials:'include' });
        if (!response.ok) throw new Error('Session expired');
        const data = await response.json() as LoginResponse;
        if (active) { setAccessToken(data.accessToken); setUser(data.user); }
      } catch {
        if (active) { setAccessToken(null); setUser(null); setStatus('unauthenticated'); }
      }
    },4*60*1000);
    return () => { active=false; clearTimeout(timer); };
  },[accessToken]);

  const request = useCallback(async (path: string, body?: unknown) => {
    const res = await fetch(`${API_BASE}/api/v1/auth/${path}`, {
      method:'POST',credentials:'include',headers:{ 'Content-Type':'application/json' },
      body:body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to complete authentication. Please try again.');
    return data;
  },[]);

  const acceptSession = useCallback((data: LoginResponse) => {
    setPendingApproval(false);
    setChallenge(null);
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
  },[]);

  const startAuthentication = useCallback(async (path: string, body: unknown): Promise<boolean> => {
    const id = ++operation.current;
    setError(null);
    setPendingApproval(false);
    try {
      const data = await request(path,body);
      if (id !== operation.current) return false;
      if (data.pendingApproval) { setChallenge(null); setPendingApproval(true); return false; }
      if (data.requiresOtp) { setChallenge(data); return false; }
      acceptSession(data);
      return true;
    } catch (err) {
      if (id === operation.current) setError(err instanceof Error ? err.message : 'Unable to connect. Please try again.');
      return false;
    }
  },[request,acceptSession]);

  const login = useCallback((email: string,password: string) => startAuthentication('login',{ email,password }),[startAuthentication]);
  const register = useCallback((data: RegisterRequest) => startAuthentication('register',data),[startAuthentication]);
  const verifyOtp = useCallback(async (code: string, onVerified?: () => void): Promise<'authenticated' | 'pending' | false> => {
    const id = operation.current;
    setError(null);
    try {
      const data = await request('otp/verify',{ code });
      if (id !== operation.current) return false;
      if (data.pendingApproval) { setChallenge(null); setPendingApproval(true); return 'pending'; }
      onVerified?.();
      await new Promise(resolve => window.setTimeout(resolve, 450));
      if (id !== operation.current) return false;
      acceptSession(data);
      return 'authenticated';
    } catch (err) { setError((err as Error).message); return false; }
  },[request,acceptSession]);
  const resendOtp = useCallback(async () => {
    const id = operation.current;
    setError(null);
    try {
      const data = await request('otp/resend');
      if (id !== operation.current) return false;
      setChallenge(data); return true;
    } catch (err) { setError((err as Error).message); return false; }
  },[request]);
  const cancelChallenge = useCallback(async () => {
    ++operation.current;
    setChallenge(null); setError(null);
    setPendingApproval(false);
    try { await request('otp/cancel'); } catch { /* The challenge still expires server-side. */ }
  },[request]);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API_BASE}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      ++operation.current;
      setChallenge(null);
      setPendingApproval(false);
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
        challenge,
        pendingApproval,
        register,
        verifyOtp,
        resendOtp,
        cancelChallenge,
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
