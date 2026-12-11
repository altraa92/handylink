import { IANAZone } from 'luxon';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { API_BASE, ApiClientError } from '../../api/client';
import { useRegisterMutation } from './api';

const TOS_VERSION = '2026-01';
const PRIVACY_VERSION = '2026-01';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
];

function detectIanaTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && IANAZone.isValidZone(resolved)) {
      return resolved;
    }
  } catch {
    // Ignore Intl errors and fall back to UTC.
  }
  return 'UTC';
}

export function RegisterPage() {
  const { setSession } = useAuth();
  const registerMutation = useRegisterMutation();
  const navigate = useNavigate();

  const detectedTz = useMemo(() => detectIanaTimezone(), []);
  const timezoneOptions = useMemo(() => {
    return COMMON_TIMEZONES.includes(detectedTz)
      ? COMMON_TIMEZONES
      : [detectedTz, ...COMMON_TIMEZONES];
  }, [detectedTz]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'customer' | 'provider'>('customer');
  const [timezone, setTimezone] = useState<string>(detectedTz);
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isAdultConfirmed) {
      setFormError('You must confirm you are 18 years or older and accept our legal terms.');
      return;
    }

    if (!IANAZone.isValidZone(timezone)) {
      setFormError('Please select a valid IANA timezone.');
      return;
    }

    try {
      const result = await registerMutation.mutateAsync({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        role,
        timezone,
        isAdultConfirmed: true,
        tosVersion: TOS_VERSION,
        privacyVersion: PRIVACY_VERSION,
      });
      setSession(result.user, result.accessToken);
      navigate(role === 'provider' ? '/provider' : '/customer', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Registration failed. Please check your details and try again.');
      }
    }
  };

  const googleParams = new URLSearchParams({
    role,
    isAdultConfirmed: String(isAdultConfirmed),
    tosVersion: TOS_VERSION,
    privacyVersion: PRIVACY_VERSION,
  });
  const googleAuthHref = `${API_BASE}/api/v1/auth/google?${googleParams.toString()}`;

  return (
    <div className="mx-auto flex max-w-lg flex-col px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Create your HandyLink account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Book trusted local pros with upfront escrow, or offer your services on HandyLink.
          </p>
        </div>

        {formError ? (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <span className="block text-sm font-medium text-slate-700">Account type</span>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <label
                className={`flex cursor-pointer flex-col rounded-xl border p-3.5 transition ${
                  role === 'customer'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="customer"
                  checked={role === 'customer'}
                  onChange={() => setRole('customer')}
                  className="sr-only"
                />
                <span className="text-sm font-semibold text-slate-900">Customer</span>
                <span className="mt-0.5 text-xs text-slate-600">Book local services</span>
              </label>

              <label
                className={`flex cursor-pointer flex-col rounded-xl border p-3.5 transition ${
                  role === 'provider'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="provider"
                  checked={role === 'provider'}
                  onChange={() => setRole('provider')}
                  className="sr-only"
                />
                <span className="text-sm font-semibold text-slate-900">Service Provider</span>
                <span className="mt-0.5 text-xs text-slate-600">Independent contractor</span>
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="reg-fullname" className="block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input
              id="reg-fullname"
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Morgan"
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700">
              Password (minimum 8 characters)
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="reg-timezone" className="block text-sm font-medium text-slate-700">
                Timezone (IANA)
              </label>
              <span className="text-xs text-slate-500">Detected: {detectedTz}</span>
            </div>
            <select
              id="reg-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                name="isAdultConfirmed"
                checked={isAdultConfirmed}
                onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                required
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs leading-relaxed text-slate-700">
                I confirm that I am at least <strong>18 years of age</strong>, and I agree to the{' '}
                <Link to="/legal/terms" className="font-medium text-indigo-600 underline">
                  Terms of Service
                </Link>
                ,{' '}
                <Link to="/legal/privacy" className="font-medium text-indigo-600 underline">
                  Privacy Policy
                </Link>
                {role === 'provider' ? (
                  <>
                    , and{' '}
                    <Link
                      to="/legal/contractor-terms"
                      className="font-medium text-indigo-600 underline"
                    >
                      Independent Contractor Terms
                    </Link>
                  </>
                ) : null}
                .
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={registerMutation.isPending}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {registerMutation.isPending ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium text-slate-400 uppercase">or</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <a
          href={googleAuthHref}
          onClick={(e) => {
            if (!isAdultConfirmed) {
              e.preventDefault();
              setFormError(
                'Please check the 18+ age confirmation and legal terms box before continuing with Google.',
              );
            }
          }}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
          Sign up with Google
        </a>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
