import type { ReactNode } from 'react';
import { IconCheck } from '../../components/BrandSvg';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';

export type FeedbackKind = 'success' | 'error';

export interface Feedback {
  kind: FeedbackKind;
  text: string;
}

/** Consistent loading / error / empty handling for every dashboard data view. */
export interface TabStateViewProps {
  isLoading: boolean;
  isError: boolean;
  errorMessage: string;
  onRetry: () => void;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  skeletonRows?: number;
  skeletonVariant?: 'card' | 'list' | 'detail';
  children: ReactNode;
}

export function TabStateView({
  isLoading,
  isError,
  errorMessage,
  onRetry,
  isEmpty = false,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  skeletonRows = 3,
  skeletonVariant = 'list',
  children,
}: TabStateViewProps) {
  if (isLoading) {
    return <LoadingSkeleton rows={skeletonRows} variant={skeletonVariant} />;
  }
  if (isError) {
    return <ErrorState message={errorMessage} onRetry={onRetry} />;
  }
  if (isEmpty) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    );
  }
  return <>{children}</>;
}

/** Crisp white surface with a small copper registration mark in the header. */
export function SectionCard({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="hl-card p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="h-4 w-[3px] shrink-0 rounded-full bg-copper" />
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
          </div>
          {description ? (
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px]">
      <span className="font-semibold text-ink-secondary">{label}</span>
      {children}
      {hint ? <span className="text-[11px] leading-4 text-ink-muted">{hint}</span> : null}
    </label>
  );
}

/** Shared control classes — the warm tokens live once in `index.css`. */
export const inputClass = 'hl-input';
export const selectClass = 'hl-input hl-select';
export const primaryButtonClass = 'hl-btn-primary';
export const secondaryButtonClass = 'hl-btn-secondary';
export const dangerButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-danger-line bg-danger-soft px-4 py-2.5 text-[13px] font-semibold text-danger transition hover:border-danger disabled:cursor-not-allowed disabled:opacity-55';

/** Warm semantic feedback — forest trust for success, crimson for errors. */
export function FeedbackNotice({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  const isError = feedback.kind === 'error';
  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] leading-relaxed ${
        isError
          ? 'border-danger-line bg-danger-soft text-danger'
          : 'border-trust-line bg-trust-soft text-trust'
      }`}
    >
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
          isError ? 'bg-danger text-surface' : 'bg-trust text-surface'
        }`}
      >
        {isError ? (
          <span className="text-[11px] font-bold">!</span>
        ) : (
          <IconCheck className="h-3 w-3" />
        )}
      </span>
      <span className="font-medium">{feedback.text}</span>
    </div>
  );
}

/** Visual listing-cap meter: pine while healthy, copper at the limit. */
export function CapMeter({
  count,
  max,
  compact = false,
}: {
  count: number;
  max: number;
  compact?: boolean;
}) {
  const percent = max > 0 ? Math.min(100, Math.round((count / max) * 100)) : 0;
  const atCap = count >= max;
  return (
    <div className="w-full">
      <div className="flex items-end justify-between gap-3">
        <p className={`hl-num font-semibold text-ink ${compact ? 'text-lg' : 'text-3xl'}`}>
          {count}{' '}
          <span className={`${compact ? 'text-sm' : 'text-lg'} font-medium text-ink-muted`}>
            / {max}
          </span>
        </p>
        <span className={`hl-num text-xs font-semibold ${atCap ? 'text-copper' : 'text-pine'}`}>
          {percent}%
        </span>
      </div>
      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-linen ring-1 ring-inset ring-line">
        <div
          className={`h-full rounded-full transition-all duration-500 ${atCap ? 'bg-copper' : 'bg-pine'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Explicit confirmation modal for destructive or high-impact provider actions. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Keep it',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pine/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-lift">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="h-5 w-[3px] rounded-full bg-copper" />
          <h2 className="font-serif text-xl font-semibold text-ink">{title}</h2>
        </div>
        <div className="mt-3 text-[13px] leading-relaxed text-ink-secondary">{message}</div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button type="button" className={secondaryButtonClass} onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={destructive ? dangerButtonClass : primaryButtonClass}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
