import { useCallback, useEffect, useState } from 'react';

import { fetchCurrentUser, loginWithPassword } from '../services/authApi';
import {
  clearAuthSession,
  getStoredSession,
  saveAuthSession,
  subscribeUnauthorized,
} from '../services/tokenStore';
import type { AuthUser } from '../types/auth';

type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated';

export function useAuth() {
  const [status, setStatus] = useState<AuthStatus>(() =>
    getStoredSession() ? 'checking' : 'unauthenticated',
  );
  const [user, setUser] = useState<AuthUser | null>(() => getStoredSession()?.user ?? null);

  useEffect(() => {
    const unsubscribe = subscribeUnauthorized(() => {
      setUser(null);
      setStatus('unauthenticated');
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const stored = getStoredSession();
    if (!stored) {
      setStatus('unauthenticated');
      return;
    }

    let cancelled = false;
    void fetchCurrentUser()
      .then((verifiedUser) => {
        if (cancelled) return;
        setUser(verifiedUser);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        clearAuthSession();
        setUser(null);
        setStatus('unauthenticated');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await loginWithPassword(email, password);
    saveAuthSession(session);
    setUser(session.user);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(() => {
    clearAuthSession();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  return { status, user, login, logout };
}
