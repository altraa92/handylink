import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyIllustrationSvg } from './BrandSvg';

/* ==========================================================================
   Shared UI states — warm stone shimmer, blueprint empty states, refined
   semantic status tints. Public names & props are a stable contract consumed
   by booking / customer / provider / admin features.
   ========================================================================== */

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
        className={`grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 ${className}`}
        role="status"
        aria-label="Loading content"
      >
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-2xl border border-[#E6E2DA] bg-white shadow-card"
          >
            <Bone className="h-44 w-full rounded-none" />
            <div className="space-y-3 p-4">
              <Bone className="h-4 w-3/4" />
              <Bone className="h-3 w-full" />
              <Bone className="h-3 w-2/3" />
              <div className="flex items-center gap-2 pt-1">
                <Bone className="h-7 w-7 rounded-full" />
                <Bone className="h-3 w-28" />
              </div>
              <div className="flex items-center justify-between border-t border-[#EFECE5] pt-3">
                <Bone className="h-5 w-20" />
                <Bone className="h-7 w-16 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className={`space-y-6 ${className}`} role="status" aria-label="Loading details">
        <Bone className="h-4 w-48" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Bone className="h-80 w-full rounded-2xl" />
            <Bone className="h-7 w-2/3" />
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-5/6" />
            <Bone className="h-4 w-2/3" />
          </div>
          <div className="lg:col-span-5">
            <Bone className="h-96 w-full rounded-2xl" />
          </div>
        </div>
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 ${className}`} role="status" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between rounded-xl border border-[#E6E2DA] bg-white p-4"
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
      <span className="sr-only">Loading…</span>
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
      className={`hl-blueprint-light flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6D0C4] bg-white/70 px-6 py-10 text-center ${className}`}
    >
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#F2CDBD] bg-[#FDF1EC] text-[#C85A32]">
          {icon}
        </div>
      ) : (
        <EmptyIllustrationSvg className="mb-2 h-24 w-36" />
      )}
      <h3 className="text-base font-bold text-[#171614]">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#57534E]">{description}</p>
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
      className={`rounded-2xl border border-[#F3C9C3] bg-[#FDF0EE] p-5 text-[#5C1D16] ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#B4372B] ring-1 ring-[#F3C9C3]">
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
            <h3 className="text-sm font-bold text-[#7A2219]">{title}</h3>
            <p className="mt-0.5 text-sm text-[#8F2C21]">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-[#F3C9C3] bg-white px-4 py-2 text-sm font-semibold text-[#7A2219] transition hover:bg-[#FBE3DF]"
          >
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

const TONE = {
  neutral: 'bg-[#EFECE5] text-[#57534E] ring-[#E0DBD1]',
  muted: 'bg-[#F4F2EE] text-[#78716C] ring-[#E6E2DA]',
  amber: 'bg-[#FDF6E7] text-[#8A5A12] ring-[#F1DCAE]',
  pine: 'bg-[#E8EEEB] text-[#0F241D] ring-[#C9D6D0]',
  sky: 'bg-[#EAF2F6] text-[#24536B] ring-[#C6DCE7]',
  trust: 'bg-[#EAF8F2] text-[#0A6646] ring-[#BCE6D5]',
  danger: 'bg-[#FDF0EE] text-[#9A2F24] ring-[#F3C9C3]',
  copper: 'bg-[#FDF1EC] text-[#AE4B27] ring-[#F2CDBD]',
  pro: 'bg-[#0F241D] text-[#F7F5F0] ring-[#0F241D]',
} as const;

const STATUS_STYLE_MAP: Record<string, string> = {
  // Booking statuses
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
  // Dispute statuses
  open: TONE.danger,
  under_review: TONE.amber,
  resolved: TONE.trust,
  // KYC statuses
  unsubmitted: TONE.neutral,
  pending_review: TONE.amber,
  approved: TONE.trust,
  rejected: TONE.danger,
  // Plan & subscription statuses
  free: TONE.neutral,
  pro: TONE.pro,
  active: TONE.trust,
  past_due: TONE.amber,
  canceled: TONE.muted,
  // Webhook statuses
  received: TONE.neutral,
  processing: TONE.sky,
  processed: TONE.trust,
  failed: TONE.amber,
  dead_lettered: TONE.danger,
  // Roles
  customer: TONE.neutral,
  provider: TONE.copper,
  admin: TONE.pine,
};

const DOT_STYLE_MAP: Record<string, string> = {
  [TONE.amber]: 'bg-[#D99A2B]',
  [TONE.pine]: 'bg-[#0F241D]',
  [TONE.sky]: 'bg-[#3B82A6]',
  [TONE.trust]: 'bg-[#0D7A55]',
  [TONE.danger]: 'bg-[#B4372B]',
  [TONE.copper]: 'bg-[#C85A32]',
  [TONE.pro]: 'bg-[#E58A63]',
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
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap ring-1 ring-inset ${style} ${className}`}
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
        className={`flex items-center gap-3 rounded-xl border border-[#F3C9C3] bg-[#FDF0EE] px-4 py-3 text-sm font-medium text-[#7A2219] ${className}`}
      >
        <svg
          className="h-5 w-5 shrink-0 text-[#B4372B]"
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
          ? 'border-[#F2CDBD] bg-[#FDF1EC] text-[#7A3418]'
          : 'border-[#18382D] bg-[#0F241D] text-[#F7F5F0]'
      } ${className}`}
    >
      <div className="flex items-center gap-2.5 font-semibold">
        <span
          className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            isUrgent ? 'bg-white text-[#C85A32] ring-1 ring-[#F2CDBD]' : 'bg-white/10 text-[#E58A63]'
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
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 animate-ping rounded-full bg-[#C85A32]" />
          ) : null}
        </span>
        <span>{label}</span>
      </div>
      <span className="hl-num text-lg font-semibold">{formatMmSs(remainingSeconds)}</span>
      <span
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-0.5 transition-[width] duration-1000 ease-linear ${
          isUrgent ? 'bg-[#C85A32]' : 'bg-[#E58A63]'
        }`}
        style={{ width: `${progress * 100}%` }}
      />
    </div>
  );
}
