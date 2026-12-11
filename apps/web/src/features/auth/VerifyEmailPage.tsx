import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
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
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Verify your email</h1>

        {status === 'verifying' ? (
          <div className="mt-4 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-800">
            Verifying your email address...
          </div>
        ) : null}

        {status === 'verified' ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Your email has been verified. Your HandyLink account is ready to use.
            </div>
            <div className="flex gap-3">
              <Link
                to="/login"
                className="inline-flex flex-1 justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Continue to Sign In
              </Link>
              <Link
                to="/"
                className="inline-flex flex-1 justify-center rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Browse Services
              </Link>
            </div>
          </div>
        ) : (
          <>
            {status === 'error' && errorMessage ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              >
                {errorMessage}
              </div>
            ) : null}

            <p className="mt-2 text-sm text-slate-600">
              Paste the verification token from your email below if it was not detected automatically.
            </p>

            <form onSubmit={handleManualSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="verify-token" className="block text-sm font-medium text-slate-700">
                  Verification token
                </label>
                <input
                  id="verify-token"
                  type="text"
                  required
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="Paste verification token"
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={verifyMutation.isPending}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {verifyMutation.isPending ? 'Verifying...' : 'Verify email'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
