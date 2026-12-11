import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { IconArrowRight, IconCheck } from '../../components/BrandSvg';
import { AuthShell } from './AuthShell';
import { useResetPasswordMutation } from './api';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const resetMutation = useResetPasswordMutation();

  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [completed, setCompleted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!token.trim()) {
      setErrorMessage('A reset token is required.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      await resetMutation.mutateAsync({
        token: token.trim(),
        password,
      });
      setCompleted(true);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reset password. The token may be invalid or expired.',
      );
    }
  };

  return (
    <AuthShell
      eyebrow="Security Update"
      title="Set a new password"
      subtitle="Choose a strong password of at least 8 characters for your HandyLink account."
      asideHeadline="Fresh credentials, seamless continuity."
      asideBody="Once updated, sign back in to access your active holds, bookings, and escrow ledger."
    >
      {completed ? (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-trust-line bg-trust-soft p-4 text-sm text-pine">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-trust text-white">
              <IconCheck className="h-3.5 w-3.5" />
            </span>
            <p className="font-medium">
              Your password has been updated. Please sign in with your new credentials.
            </p>
          </div>
          <Link to="/login" className="hl-btn-primary w-full py-2.5">
            Sign in
            <IconArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {!searchParams.get('token') ? (
            <div>
              <label htmlFor="reset-token" className="block text-sm font-semibold text-ink">
                Reset token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token"
                className="hl-input hl-num mt-1.5"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="reset-password" className="block text-sm font-semibold text-ink">
              New password
            </label>
            <input
              id="reset-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="hl-input mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="reset-confirm" className="block text-sm font-semibold text-ink">
              Confirm password
            </label>
            <input
              id="reset-confirm"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="hl-input mt-1.5"
            />
          </div>

          <button
            type="submit"
            disabled={resetMutation.isPending}
            className="hl-btn-primary w-full py-2.5"
          >
            {resetMutation.isPending ? 'Updating password...' : 'Update password'}
          </button>

          <p className="pt-2 text-center text-sm text-ink-secondary">
            Need a new reset link?{' '}
            <Link
              to="/forgot-password"
              className="font-semibold text-copper transition hover:text-copper-hover hover:underline"
            >
              Request another
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
