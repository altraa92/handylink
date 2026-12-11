import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface LoadingSkeletonProps {
  rows?: number;
  variant?: 'card' | 'list' | 'detail';
  className?: string;
}

export function LoadingSkeleton({
  rows = 3,
  variant = 'list',
  className = '',
}: LoadingSkeletonProps) {
  if (variant === 'card') {
    return (
      <div
        className={`grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 ${className}`}
        role="status"
        aria-label="Loading content"
      >
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="mb-4 h-40 w-full rounded-xl bg-slate-200" />
            <div className="mb-2 h-4 w-1/3 rounded bg-slate-200" />
            <div className="mb-3 h-5 w-3/4 rounded bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="mt-4 flex items-center justify-between pt-3">
              <div className="h-5 w-20 rounded bg-slate-200" />
              <div className="h-5 w-16 rounded bg-slate-200" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className={`animate-pulse space-y-6 ${className}`} role="status" aria-label="Loading details">
        <div className="h-8 w-1/2 rounded-lg bg-slate-200" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="h-72 w-full rounded-2xl bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-4 w-5/6 rounded bg-slate-200" />
            <div className="h-4 w-2/3 rounded bg-slate-100" />
          </div>
          <div className="h-64 rounded-2xl bg-slate-200" />
        </div>
      </div>
    );
  }

  return (
    <div className={`animate-pulse space-y-3 ${className}`} role="status" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="space-y-2">
            <div className="h-4 w-48 rounded bg-slate-200" />
            <div className="h-3 w-32 rounded bg-slate-100" />
          </div>
          <div className="h-6 w-20 rounded-full bg-slate-200" />
        </div>
      ))}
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
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center ${className}`}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        {icon ?? (
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z"
            />
          </svg>
        )}
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-sm text-slate-600">{description}</p> : null}
      {actionLabel && actionTo ? (
        <Link
          to={actionTo}
          className="mt-5 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          {actionLabel}
        </Link>
      ) : null}
      {actionLabel && onAction && !actionTo ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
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
      className={`rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-rose-950 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-rose-900">{title}</h3>
            <p className="mt-1 text-sm text-rose-800">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-800 shadow-xs transition hover:bg-rose-100"
          >
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

const STATUS_STYLE_MAP: Record<string, string> = {
  // Booking statuses
  held: 'bg-amber-50 text-amber-800 ring-amber-200',
  payment_pending_review: 'bg-amber-50 text-amber-800 ring-amber-200',
  confirmed: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  in_progress: 'bg-sky-50 text-sky-800 ring-sky-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  canceled_by_customer: 'bg-slate-100 text-slate-700 ring-slate-200',
  canceled_by_provider: 'bg-slate-100 text-slate-700 ring-slate-200',
  disputed: 'bg-rose-50 text-rose-800 ring-rose-200',
  expired: 'bg-slate-100 text-slate-600 ring-slate-200',
  orphaned_payment: 'bg-rose-50 text-rose-800 ring-rose-200',
  // Dispute statuses
  open: 'bg-rose-50 text-rose-800 ring-rose-200',
  under_review: 'bg-amber-50 text-amber-800 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  // KYC statuses
  unsubmitted: 'bg-slate-100 text-slate-700 ring-slate-200',
  pending_review: 'bg-amber-50 text-amber-800 ring-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 ring-rose-200',
  // Plan & subscription statuses
  free: 'bg-slate-100 text-slate-700 ring-slate-200',
  pro: 'bg-indigo-600 text-white ring-indigo-600',
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  past_due: 'bg-amber-50 text-amber-800 ring-amber-200',
  canceled: 'bg-slate-100 text-slate-600 ring-slate-200',
  // Webhook statuses
  received: 'bg-slate-100 text-slate-700 ring-slate-200',
  processing: 'bg-sky-50 text-sky-800 ring-sky-200',
  processed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  failed: 'bg-amber-50 text-amber-800 ring-amber-200',
  dead_lettered: 'bg-rose-50 text-rose-800 ring-rose-200',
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
  const style = STATUS_STYLE_MAP[normalized] ?? 'bg-slate-100 text-slate-700 ring-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${style} ${className}`}
    >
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
        className={`flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 ${className}`}
      >
        <svg className="h-5 w-5 shrink-0 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>{expiredMessage}</span>
      </div>
    );
  }

  const isUrgent = remainingSeconds <= 120;
  return (
    <div
      role="timer"
      aria-live="polite"
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
        isUrgent
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-indigo-200 bg-indigo-50 text-indigo-950'
      } ${className}`}
    >
      <div className="flex items-center gap-2.5 font-medium">
        <svg
          className={`h-5 w-5 shrink-0 ${isUrgent ? 'text-amber-600' : 'text-indigo-600'}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>{label}</span>
      </div>
      <span className="font-mono text-base font-bold tabular-nums">{formatMmSs(remainingSeconds)}</span>
    </div>
  );
}
