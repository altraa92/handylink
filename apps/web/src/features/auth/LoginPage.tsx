import type { UserRole } from '@handylink/shared';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { API_BASE, ApiClientError } from '../../api/client';
import { GoogleGlyph, IconArrowRight } from '../../components/BrandSvg';
import { AuthShell } from './AuthShell';
import { useLoginMutation } from './api';

function getDefaultRedirect(role: UserRole): string {
  switch (role) {
    case 'customer':
      return '/customer';
    case 'provider':
      return '/provider';
    case 'admin':
      return '/admin';
  }
}

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

export function LoginPage() {
  const { setSession } = useAuth();
  const loginMutation = useLoginMutation();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const state = (location.state as LocationState | null) ?? null;
  const fromPath = state?.from?.pathname
    ? `${state.from.pathname}${state.from.search ?? ''}`
    : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    try {
      const result = await loginMutation.mutateAsync({
        email: email.trim(),
        password,
      });
      setSession(result.user, result.accessToken);
      navigate(fromPath ?? getDefaultRedirect(result.user.role), { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to sign in right now. Please try again.');
      }
    }
  };

  return (
    <AuthShell
      eyebrow="Sign In"
      title="Welcome back"
      subtitle="Sign in to manage bookings, services, and escrow payouts."
    >
      {formError ? (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          {formError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-semibold text-ink">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="hl-input mt-1.5"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="block text-sm font-semibold text-ink">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-copper transition hover:text-copper-hover hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="hl-input mt-1.5"
          />
        </div>

        <button
          type="submit"
          disabled={loginMutation.isPending}
          className="hl-btn-primary w-full py-2.5"
        >
          {loginMutation.isPending ? 'Signing in...' : 'Sign in'}
          {!loginMutation.isPending ? <IconArrowRight className="h-4 w-4" /> : null}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-line" />
        <span className="hl-eyebrow text-ink-faint">or</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      <a
        href={`${API_BASE}/api/v1/auth/google`}
        className="hl-btn-secondary w-full py-2.5"
      >
        <GoogleGlyph className="h-4 w-4" />
        Continue with Google
      </a>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        New to HandyLink?{' '}
        <Link
          to="/register"
          className="font-semibold text-copper transition hover:text-copper-hover hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
