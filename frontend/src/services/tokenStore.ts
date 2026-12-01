import type { AuthSession, AuthUser } from '../types/auth';

const STORAGE_KEY = 'anemohub_auth_session';

type UnauthorizedListener = () => void;
const listeners = new Set<UnauthorizedListener>();

export function getStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.access_token || !parsed.user?.id || !parsed.user?.email) {
      return null;
    }
    return {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token || '',
      expires_in: parsed.expires_in || 3600,
      user: parsed.user,
    };
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  return getStoredSession()?.access_token ?? null;
}

export function getRefreshToken(): string | null {
  return getStoredSession()?.refresh_token || null;
}

export function getStoredUser(): AuthUser | null {
  return getStoredSession()?.user ?? null;
}

export function saveAuthSession(session: AuthSession): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearAuthSession(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}

export function subscribeUnauthorized(listener: UnauthorizedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyUnauthorized(): void {
  clearAuthSession();
  listeners.forEach((listener) => listener());
}
