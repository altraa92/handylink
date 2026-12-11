import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { IconArrowLeft, IconArrowRight, IconCheck } from '../../components/BrandSvg';
import { AuthShell } from './AuthShell';
import { useForgotPasswordMutation } from './api';

export function ForgotPasswordPage() {
  const forgotMutation = useForgotPasswordMutation();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    try {
      await forgotMutation.mutateAsync(email.trim());
      setSubmitted(true);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to process your request right now.',
      );
    }
  };

  return (
    <AuthShell
      eyebrow="Account Recovery"
      title="Reset your password"
      subtitle="Enter your account email and we will send a password reset link if an account exists."
      asideHeadline="Recover access without compromising escrow security."
      asideBody="Password reset links are single-use, time-bounded, and rotate active sessions upon completion."
    >
      {submitted ? (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-trust-line bg-trust-soft p-4 text-sm text-pine">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-trust text-white">
              <IconCheck className="h-3.5 w-3.5" />
            </span>
            <p className="leading-relaxed">
              If an account matches <strong className="font-semibold">{email.trim()}</strong>, a
              password reset link has been sent. Check your inbox (or Mailpit in local dev).
            </p>
          </div>
          <Link to="/login" className="hl-btn-primary w-full py-2.5">
            <IconArrowLeft className="h-4 w-4" />
            Back to Sign In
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

          <div>
            <label htmlFor="forgot-email" className="block text-sm font-semibold text-ink">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="hl-input mt-1.5"
            />
          </div>

          <button
            type="submit"
            disabled={forgotMutation.isPending}
            className="hl-btn-primary w-full py-2.5"
          >
            {forgotMutation.isPending ? 'Sending...' : 'Send reset link'}
            {!forgotMutation.isPending ? <IconArrowRight className="h-4 w-4" /> : null}
          </button>

          <p className="pt-2 text-center text-sm text-ink-secondary">
            Remembered your password?{' '}
            <Link
              to="/login"
              className="font-semibold text-copper transition hover:text-copper-hover hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
