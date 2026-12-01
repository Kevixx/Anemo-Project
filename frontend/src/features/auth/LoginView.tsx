import { useState } from 'react';
import type { FormEvent } from 'react';

import { AlertBanner } from '../../components/AlertBanner';

interface LoginViewProps {
  onLogin: (email: string, password: string) => Promise<void>;
}

export function LoginView({ onLogin }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onLogin(email.trim(), password);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign in. Please try again.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-card" aria-label="Sign in to AnemoHub">
        <div className="auth-card__brand">
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">AnemoHub</span>
        </div>

        <h1 className="auth-card__title">Sign in to continue</h1>
        <p className="auth-card__subtitle">
          Private underwater footage &amp; AI analysis workspace. Invite-only access.
        </p>

        {error ? (
          <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span className="form-field__label">Email</span>
            <input
              type="email"
              className="form-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              disabled={isSubmitting}
            />
          </label>

          <label className="form-field">
            <span className="form-field__label">Password</span>
            <input
              type="password"
              className="form-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
              disabled={isSubmitting}
            />
          </label>

          <button type="submit" className="btn btn--primary auth-form__submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </section>
    </div>
  );
}
