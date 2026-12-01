import type { AuthSession, AuthUser } from '../types/auth';
import { requestJson } from './httpClient';

export function loginWithPassword(email: string, password: string): Promise<AuthSession> {
  return requestJson<AuthSession>('/auth/login', {
    method: 'POST',
    skipAuth: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

export function fetchCurrentUser(): Promise<AuthUser> {
  return requestJson<AuthUser>('/auth/me');
}
