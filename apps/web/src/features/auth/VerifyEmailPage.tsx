import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { IconArrowRight, IconCheck } from '../../components/BrandSvg';
import { AuthShell } from './AuthShell';
import { useVerifyEmailMutation } from './api';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const urlToken = searchParams.get('token') ?? '';
  const [manualToken, setManualToken] = useState(urlToken);
  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'error'>(
    urlToken ? 'verifying' : 'idle',
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const verifyMutation = useVerifyEmailMutation();
  const attemptedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!urlToken || attemptedTokenRef.current === urlToken) {
      return;
    }
    attemptedTokenRef.current = urlToken;
    setStatus('verifying');
    setErrorMessage(null);

    verifyMutation
      .mutateAsync(urlToken)
      .then(() => {
        setStatus('verified');
      })
      .catch((err: unknown) => {
        setStatus('error');
        setErrorMessage(
          err instanceof ApiClientError
            ? err.message
            : 'Invalid or expired verification token.',
        );
      });
  }, [urlToken, verifyMutation]);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setStatus('verifying');
    setErrorMessage(null);

    try {
      await verifyMutation.mutateAsync(manualToken.trim());
      setStatus('verified');
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : 'Invalid or expired verification token.',
      );
    }
  };

  return (
    <AuthShell
      eyebrow="Email Verification"
      title="Verify your email"
      subtitle="Confirm your email address to activate notifications, receipts, and escrow updates."
      asideHeadline="Verified accounts keep every booking accountable."
      asideBody="Email verification confirms your contact channel for booking receipts, schedule updates, and dispute notices."
    >
      {status === 'verifying' ? (
        <div
          role="status"
          className="mb-5 rounded-xl border border-pine-mist bg-pine-soft px-4 py-3 text-sm font-medium text-pine"
        >
          Verifying your email address...
        </div>
      ) : null}

      {status === 'verified' ? (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-trust-line bg-trust-soft p-4 text-sm text-pine">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-trust text-white">
              <IconCheck className="h-3.5 w-3.5" />
            </span>
            <p className="font-medium">
              Your email has been verified. Your HandyLink account is ready to use.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/login" className="hl-btn-primary flex-1 py-2.5">
              Continue to Sign In
              <IconArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/" className="hl-btn-secondary flex-1 py-2.5">
              Browse Services
            </Link>
          </div>
        </div>
      ) : (
        <>
          {status === 'error' && errorMessage ? (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <p className="text-sm leading-relaxed text-ink-secondary">
            Paste the verification token from your email below if it was not detected automatically.
          </p>

          <form onSubmit={handleManualSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="verify-token" className="block text-sm font-semibold text-ink">
                Verification token
              </label>
              <input
                id="verify-token"
                type="text"
                required
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Paste verification token"
                className="hl-input hl-num mt-1.5"
              />
            </div>

            <button
              type="submit"
              disabled={verifyMutation.isPending}
              className="hl-btn-primary w-full py-2.5"
            >
              {verifyMutation.isPending ? 'Verifying...' : 'Verify email'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            Already verified?{' '}
            <Link
              to="/login"
              className="font-semibold text-copper transition hover:text-copper-hover hover:underline"
            >
              Sign in
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
