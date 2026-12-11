import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyIllustrationSvg } from './BrandSvg';

export interface LoadingSkeletonProps {
  rows?: number;
  variant?: 'card' | 'list' | 'detail';
  className?: string;
}

function Bone({ className }: { className: string }) {
  return <div className={`hl-shimmer rounded-md ${className}`} />;
}

export function LoadingSkeleton({
  rows = 3,
  variant = 'list',
  className = '',
}: LoadingSkeletonProps) {
  if (variant === 'card') {
    return (
      <div
        className={`grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${className}`}
        role="status"
        aria-label="Loading content"
      >
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="space-y-3">
            <Bone className="aspect-[4/3] w-full rounded-2xl" />
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Bone className="h-4 w-3/4" />
                <Bone className="h-4 w-10" />
              </div>
              <Bone className="h-3.5 w-1/2" />
              <Bone className="h-3.5 w-1/3" />
              <Bone className="h-4 w-24 pt-1" />
            </div>
          </div>
        ))}
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className={`space-y-6 ${className}`} role="status" aria-label="Loading details">
        <Bone className="h-5 w-32" />
        <Bone className="h-8 w-1/2" />
        <Bone className="h-[360px] w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Bone className="h-12 w-2/3" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-5/6" />
          </div>
          <div className="lg:col-span-5">
            <Bone className="h-72 w-full rounded-2xl" />
          </div>
        </div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 ${className}`} role="status" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white p-4"
        >
          <div className="flex items-center gap-3">
            <Bone className="h-9 w-9 rounded-lg" />
            <div className="space-y-2">
              <Bone className="h-3.5 w-48" />
              <Bone className="h-3 w-32" />
            </div>
          </div>
          <Bone className="h-6 w-20 rounded-full" />
        </div>
      ))}
      <span className="sr-only">Loading...</span>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTo?: string;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionTo,
  icon,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/60 px-6 py-12 text-center ${className}`}
    >
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700">
          {icon}
        </div>
      ) : (
        <EmptyIllustrationSvg className="mb-2 h-24 w-36 opacity-85" />
      )}
      <h3 className="text-base font-semibold text-neutral-900">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-neutral-500">{description}</p>
      ) : null}
      {actionLabel && actionTo ? (
        <Link to={actionTo} className="hl-btn-primary mt-5">
          {actionLabel}
        </Link>
      ) : null}
      {actionLabel && onAction && !actionTo ? (
        <button type="button" onClick={onAction} className="hl-btn-primary mt-5">
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  className = '',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`rounded-2xl border border-red-200 bg-red-50/70 p-5 text-red-950 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-red-600 ring-1 ring-red-200">
            <svg
              className="h-[18px] w-[18px]"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 2.8 18 16.6H2z" fill="currentColor" fillOpacity={0.1} />
              <path d="M10 8v3.6" />
              <circle cx="10" cy="14" r="0.6" fill="currentColor" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-red-900">{title}</h3>
            <p className="mt-0.5 text-sm text-red-700">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-800 transition hover:bg-red-50"
          >
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

const TONE = {
  neutral: 'bg-neutral-100 text-neutral-700 ring-neutral-200',
  muted: 'bg-neutral-50 text-neutral-500 ring-neutral-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  pine: 'bg-neutral-100 text-neutral-900 ring-neutral-300',
  sky: 'bg-sky-50 text-sky-800 ring-sky-200',
  trust: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  danger: 'bg-red-50 text-red-800 ring-red-200',
  copper: 'bg-teal-50 text-teal-800 ring-teal-200',
  pro: 'bg-neutral-900 text-white ring-neutral-900',
} as const;

const STATUS_STYLE_MAP: Record<string, string> = {
  held: TONE.amber,
  payment_pending_review: TONE.amber,
  confirmed: TONE.pine,
  in_progress: TONE.sky,
  completed: TONE.trust,
  canceled_by_customer: TONE.neutral,
  canceled_by_provider: TONE.neutral,
  disputed: TONE.danger,
  expired: TONE.muted,
  orphaned_payment: TONE.danger,
  open: TONE.danger,
  under_review: TONE.amber,
  resolved: TONE.trust,
  unsubmitted: TONE.neutral,
  pending_review: TONE.amber,
  approved: TONE.trust,
  rejected: TONE.danger,
  free: TONE.neutral,
  pro: TONE.pro,
  active: TONE.trust,
  past_due: TONE.amber,
  canceled: TONE.muted,
  received: TONE.neutral,
  processing: TONE.sky,
  processed: TONE.trust,
  failed: TONE.amber,
  dead_lettered: TONE.danger,
  customer: TONE.neutral,
  provider: TONE.copper,
  admin: TONE.pine,
};

const DOT_STYLE_MAP: Record<string, string> = {
  [TONE.amber]: 'bg-amber-500',
  [TONE.pine]: 'bg-neutral-900',
  [TONE.sky]: 'bg-sky-600',
  [TONE.trust]: 'bg-emerald-600',
  [TONE.danger]: 'bg-red-600',
  [TONE.copper]: 'bg-teal-600',
  [TONE.pro]: 'bg-teal-400',
};

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className = '' }: StatusBadgeProps) {
  const normalized = status.toLowerCase();
  const style = STATUS_STYLE_MAP[normalized] ?? TONE.neutral;
  const dot = DOT_STYLE_MAP[style];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap ring-1 ring-inset ${style} ${className}`}
    >
      {dot ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" /> : null}
      {label ?? formatStatusLabel(status)}
    </span>
  );
}

export interface CountdownBannerProps {
  expiresAt: string | Date;
  onExpire?: () => void;
  label?: string;
  expiredMessage?: string;
  className?: string;
}

function getRemainingSeconds(expiresAt: string | Date): number {
  const targetMs = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
}

function formatMmSs(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const HOLD_WINDOW_SECONDS = 600;

export function CountdownBanner({
  expiresAt,
  onExpire,
  label = 'Slot hold expires in',
  expiredMessage = 'This hold has expired. Please choose another available time slot.',
  className = '',
}: CountdownBannerProps) {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    getRemainingSeconds(expiresAt),
  );
  const expiredFiredRef = useRef(false);

  useEffect(() => {
    expiredFiredRef.current = false;
    setRemainingSeconds(getRemainingSeconds(expiresAt));

    const timer = window.setInterval(() => {
      const next = getRemainingSeconds(expiresAt);
      setRemainingSeconds(next);
      if (next <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpire?.();
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [expiresAt, onExpire]);

  useEffect(() => {
    if (remainingSeconds <= 0 && !expiredFiredRef.current) {
      expiredFiredRef.current = true;
      onExpire?.();
    }
  }, [remainingSeconds, onExpire]);

  if (remainingSeconds <= 0) {
    return (
      <div
        role="alert"
        className={`flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900 ${className}`}
      >
        <svg
          className="h-5 w-5 shrink-0 text-red-600"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="7" />
          <path d="M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2" />
        </svg>
        <span>{expiredMessage}</span>
      </div>
    );
  }

  const isUrgent = remainingSeconds <= 120;
  const progress = Math.min(1, remainingSeconds / HOLD_WINDOW_SECONDS);

  return (
    <div
      role="timer"
      aria-live="polite"
      className={`relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-3 text-sm ${
        isUrgent
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-neutral-800 bg-neutral-900 text-white'
      } ${className}`}
    >
      <div className="flex items-center gap-2.5 font-semibold">
        <span
          className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            isUrgent ? 'bg-white text-amber-600 ring-1 ring-amber-200' : 'bg-white/10 text-teal-400'
          }`}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 2.5h8M6 17.5h8M6.6 2.5c0 4 6.8 4.4 6.8 7.5s-6.8 3.5-6.8 7.5M13.4 2.5c0 4-6.8 4.4-6.8 7.5s6.8 3.5 6.8 7.5" />
          </svg>
          {isUrgent ? (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 animate-ping rounded-full bg-amber-600" />
          ) : null}
        </span>
        <span>{label}</span>
      </div>
      <span className="hl-num text-lg font-semibold">{formatMmSs(remainingSeconds)}</span>
      <span
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-0.5 transition-[width] duration-1000 ease-linear ${
          isUrgent ? 'bg-amber-600' : 'bg-teal-400'
        }`}
        style={{ width: `${progress * 100}%` }}
      />
    </div>
  );
}
