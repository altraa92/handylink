import { IANAZone } from 'luxon';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { API_BASE, ApiClientError } from '../../api/client';
import { GoogleGlyph, IconArrowRight, IconCheck } from '../../components/BrandSvg';
import { AuthShell } from './AuthShell';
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
    <AuthShell
      eyebrow="Get Started"
      title="Create your HandyLink account"
      subtitle="Book trusted local pros with upfront escrow, or offer your services on HandyLink."
      asideHeadline="Join a marketplace built on precision and fair settlement."
      asideBody="Whether you are booking a home specialist or growing your independent trade, HandyLink keeps schedules and payouts rock-solid."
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
          <span className="block text-sm font-semibold text-ink">Account type</span>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className={`relative flex cursor-pointer flex-col rounded-xl border p-3.5 transition ${
                role === 'customer'
                  ? 'border-pine bg-pine-soft/55 ring-1 ring-pine'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-canvas'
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">Customer</span>
                {role === 'customer' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-pine text-canvas">
                    <IconCheck className="h-3 w-3" />
                  </span>
                ) : null}
              </div>
              <span className="mt-0.5 text-xs text-ink-secondary">Book local services</span>
            </label>

            <label
              className={`relative flex cursor-pointer flex-col rounded-xl border p-3.5 transition ${
                role === 'provider'
                  ? 'border-pine bg-pine-soft/55 ring-1 ring-pine'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-canvas'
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">Service Provider</span>
                {role === 'provider' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-pine text-canvas">
                    <IconCheck className="h-3 w-3" />
                  </span>
                ) : null}
              </div>
              <span className="mt-0.5 text-xs text-ink-secondary">Independent contractor</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-fullname" className="block text-sm font-semibold text-ink">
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
              className="hl-input mt-1.5"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-semibold text-ink">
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
              className="hl-input mt-1.5"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-sm font-semibold text-ink">
            Password <span className="font-normal text-ink-muted">(minimum 8 characters)</span>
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
            className="hl-input mt-1.5"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="reg-timezone" className="block text-sm font-semibold text-ink">
              Timezone (IANA)
            </label>
            <span className="hl-num text-[11px] text-ink-muted">Detected: {detectedTz}</span>
          </div>
          <select
            id="reg-timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="hl-input hl-select mt-1.5"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-line bg-canvas p-3.5">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              name="isAdultConfirmed"
              checked={isAdultConfirmed}
              onChange={(e) => setIsAdultConfirmed(e.target.checked)}
              required
              className="mt-0.5 h-4 w-4 rounded border-line-strong accent-pine"
            />
            <span className="text-xs leading-relaxed text-ink-secondary">
              I confirm that I am at least{' '}
              <strong className="font-semibold text-ink">18 years of age</strong>, and I agree to
              the{' '}
              <Link
                to="/legal/terms"
                className="font-semibold text-copper underline decoration-copper/40 underline-offset-2 hover:text-copper-hover"
              >
                Terms of Service
              </Link>
              ,{' '}
              <Link
                to="/legal/privacy"
                className="font-semibold text-copper underline decoration-copper/40 underline-offset-2 hover:text-copper-hover"
              >
                Privacy Policy
              </Link>
              {role === 'provider' ? (
                <>
                  , and{' '}
                  <Link
                    to="/legal/contractor-terms"
                    className="font-semibold text-copper underline decoration-copper/40 underline-offset-2 hover:text-copper-hover"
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
          className="hl-btn-primary w-full py-2.5"
        >
          {registerMutation.isPending ? 'Creating account...' : 'Create account'}
          {!registerMutation.isPending ? <IconArrowRight className="h-4 w-4" /> : null}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-line" />
        <span className="hl-eyebrow text-ink-faint">or</span>
        <div className="h-px flex-1 bg-line" />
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
        className="hl-btn-secondary w-full py-2.5"
      >
        <GoogleGlyph className="h-4 w-4" />
        Sign up with Google
      </a>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-copper transition hover:text-copper-hover hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
