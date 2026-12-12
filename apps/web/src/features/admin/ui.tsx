import { formatMinorUsd } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconCheck } from '../../components/BrandSvg';

/* ==========================================================================
   Admin Operations Console: shared primitives
   Warm architectural tokens only: canvas / linen / pine / copper / trust.
   Every primitive is tuned for high-density fintech operations work.
   ========================================================================== */

export const inputClass =
  'block w-full rounded-xl border border-line bg-surface px-3 py-2 text-[13px] leading-5 text-ink shadow-[inset_0_1px_0_0_rgb(255_255_255/0.65)] outline-none transition placeholder:text-ink-faint hover:border-line-strong focus:border-pine focus:shadow-[0_0_0_3px_rgb(15_36_29/0.14)] disabled:cursor-not-allowed disabled:border-line disabled:bg-linen disabled:text-ink-muted';

/** Warm bespoke-chevron select. Compose with inputClass. `pr-9` keeps the
 *  generated chevron clear of typed text regardless of utility ordering. */
export const selectClass = `${inputClass} hl-select pr-9`;

export const primaryButtonClass = 'hl-btn-primary whitespace-nowrap';

export const secondaryButtonClass = 'hl-btn-secondary whitespace-nowrap';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-danger px-4 py-2.5 text-sm leading-5 font-semibold text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.12),0_1px_2px_0_rgb(23_22_20/0.22)] transition hover:bg-[#9b2f25] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55';

export const successButtonClass =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-trust px-4 py-2.5 text-sm leading-5 font-semibold text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.12),0_1px_2px_0_rgb(23_22_20/0.22)] transition hover:bg-[#0a6245] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55';

/* Compact table-scoped actions: 11px type, 8px radius, operational density. */
export const tableActionClass =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] leading-4 font-semibold text-ink-secondary transition hover:border-line-strong hover:bg-linen disabled:cursor-not-allowed disabled:opacity-50';

export const tablePrimaryActionClass =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-pine px-2.5 py-1.5 text-[11px] leading-4 font-semibold text-white transition hover:bg-pine-hover disabled:cursor-not-allowed disabled:opacity-50';

export const tableTrustActionClass =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-trust-line bg-trust-soft px-2.5 py-1.5 text-[11px] leading-4 font-semibold text-trust transition hover:bg-trust hover:text-white disabled:cursor-not-allowed disabled:opacity-50';

export const tableDangerActionClass =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1.5 text-[11px] leading-4 font-semibold text-danger transition hover:bg-danger hover:text-white disabled:cursor-not-allowed disabled:opacity-50';

/* Shared warm-stone data table scale. */
export const tableClass = 'w-full min-w-full border-collapse text-left text-[12.5px] leading-5';
export const thClass =
  'hl-eyebrow whitespace-nowrap border-b border-line bg-linen/70 px-3 py-2 text-ink-muted';
export const tdClass = 'border-b border-line/60 px-3 py-2.5 align-top';
export const tableRowClass = 'transition-colors hover:bg-linen/40';

export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return formatMinorUsd(Math.trunc(value));
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = DateTime.fromISO(value, { zone: 'utc' });
  if (!parsed.isValid) return value;
  return parsed.toLocal().toFormat('LLL d, yyyy · HH:mm');
}

export function shortId(value: string, length = 8): string {
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

export interface SectionCardProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: 'default' | 'danger' | 'success';
}

const SECTION_TONES: Record<
  NonNullable<SectionCardProps['tone']>,
  { card: string; head: string }
> = {
  default: { card: 'border-line bg-surface', head: 'border-line bg-linen/60' },
  danger: { card: 'border-danger-line bg-surface', head: 'border-danger-line bg-danger-soft/70' },
  success: { card: 'border-trust-line bg-surface', head: 'border-trust-line bg-trust-soft/70' },
};

export function SectionCard({
  title,
  description,
  actions,
  children,
  className = '',
  tone = 'default',
}: SectionCardProps) {
  const tones = SECTION_TONES[tone];
  return (
    <section
      className={`overflow-hidden rounded-2xl border shadow-card ${tones.card} ${className}`}
    >
      <header
        className={`flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-start sm:justify-between ${tones.head}`}
      >
        <div className="min-w-0">
          <h2 className="text-[13.5px] leading-5 font-bold tracking-tight text-ink">{title}</h2>
          {description ? (
            <p className="mt-0.5 max-w-3xl text-[11.5px] leading-5 text-ink-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export interface FilterChipProps {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}

export function FilterChip({ active, label, count, onClick }: FilterChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] leading-4 font-semibold transition ${
        active
          ? 'border-pine bg-pine text-white shadow-[0_1px_2px_rgb(15_36_29/0.22)]'
          : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-linen hover:text-ink'
      }`}
    >
      {label}
      {count !== undefined ? (
        <span
          className={`hl-num rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
            active ? 'bg-white/20 text-white' : 'bg-linen text-ink-muted'
          }`}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

export interface DeltaBadgeProps {
  deltaMinor: number;
  suffix?: string;
  className?: string;
}

export function DeltaBadge({ deltaMinor, suffix = 'Balanced', className = '' }: DeltaBadgeProps) {
  const balanced = deltaMinor === 0;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] leading-4 font-bold ${
        balanced
          ? 'border-trust-line bg-trust-soft text-trust'
          : 'border-danger-line bg-danger-soft text-danger'
      } ${className}`}
    >
      {balanced ? (
        <IconCheck className="h-3.5 w-3.5" />
      ) : (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-danger" />
      )}
      <span className="hl-num">Delta = {formatMoney(deltaMinor)}</span>
      <span className={balanced ? 'text-trust/80' : 'text-danger/80'}>
        {balanced ? suffix : ' (Imbalance)'}
      </span>
    </span>
  );
}

export interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  tone?: 'default' | 'danger';
}

export function ModalShell({
  title,
  description,
  onClose,
  children,
  footer,
  wide,
  tone = 'default',
}: ModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const danger = tone === 'danger';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-pine/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border bg-surface shadow-lift sm:rounded-2xl ${
          danger ? 'border-danger-line' : 'border-line'
        } ${wide ? 'sm:max-w-4xl' : 'sm:max-w-xl'}`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b px-5 py-4 ${
            danger ? 'border-danger-line bg-danger-soft/70' : 'border-line bg-linen/60'
          }`}
        >
          <div className="min-w-0">
            <p className={`hl-eyebrow ${danger ? 'text-danger' : 'text-copper'}`}>
              {danger ? 'High-impact · Audited' : 'Operations action'}
            </p>
            <h2 className="mt-1 text-base leading-6 font-bold tracking-tight text-ink">{title}</h2>
            {description ? (
              <p className="mt-1 max-w-2xl text-[11.5px] leading-5 text-ink-muted">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg border border-transparent p-1.5 text-ink-muted transition hover:border-line hover:bg-surface hover:text-ink"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-linen/60 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Back-compat alias used by earlier admin tabs. */
export const Modal = ModalShell;

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}

export function FormField({ label, htmlFor, hint, children }: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-[11.5px] leading-4 font-semibold text-ink-secondary"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="text-[11px] leading-4 text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export interface MoneyInputProps {
  id: string;
  label: string;
  valueMinor: number | null;
  onChange: (valueMinor: number | null) => void;
  hint?: string;
  required?: boolean;
}

/**
 * Dual dollar/minor-unit entry. The two inputs stay in sync so admins can paste
 * either a human dollar value or the exact integer minor units the API expects.
 */
export function MoneyInput({ id, label, valueMinor, onChange, hint, required }: MoneyInputProps) {
  const [dollars, setDollars] = useState<string>(
    valueMinor === null ? '' : (valueMinor / 100).toFixed(2),
  );
  const [minorText, setMinorText] = useState<string>(
    valueMinor === null ? '' : String(valueMinor),
  );
  const lastEmittedRef = useRef<number | null>(valueMinor);

  useEffect(() => {
    if (valueMinor === lastEmittedRef.current) return;
    lastEmittedRef.current = valueMinor;
    setDollars(valueMinor === null ? '' : (valueMinor / 100).toFixed(2));
    setMinorText(valueMinor === null ? '' : String(valueMinor));
  }, [valueMinor]);

  const emit = (next: number | null) => {
    lastEmittedRef.current = next;
    onChange(next);
  };

  const handleDollars = (raw: string) => {
    setDollars(raw);
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      setMinorText('');
      emit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const minor = Math.round(parsed * 100);
    if (!Number.isSafeInteger(minor)) return;
    setMinorText(String(minor));
    emit(minor);
  };

  const handleMinor = (raw: string) => {
    setMinorText(raw);
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      setDollars('');
      emit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0 || !Number.isSafeInteger(parsed)) return;
    setDollars((parsed / 100).toFixed(2));
    emit(parsed);
  };

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[11.5px] leading-4 font-semibold text-ink-secondary"
      >
        {label}
        {required ? <span className="ml-0.5 text-danger">*</span> : null}
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[13px] font-semibold text-ink-muted">
            $
          </span>
          <input
            id={id}
            type="text"
            inputMode="decimal"
            value={dollars}
            onChange={(event) => handleDollars(event.target.value)}
            placeholder="0.00"
            className={`${inputClass} pl-7`}
          />
        </div>
        <div className="relative">
          <input
            id={`${id}-minor`}
            type="number"
            min={0}
            step={1}
            value={minorText}
            onChange={(event) => handleMinor(event.target.value)}
            placeholder="Minor units"
            aria-label={`${label} in minor units`}
            className={`${inputClass} pr-14`}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[10px] font-semibold tracking-[0.08em] text-ink-faint uppercase">
            minor
          </span>
        </div>
      </div>
      {hint ? <p className="text-[11px] leading-4 text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'warn' | 'danger';
}

const STAT_TONES: Record<
  NonNullable<StatCardProps['tone']>,
  { value: string; accent: string }
> = {
  default: { value: 'text-ink', accent: 'bg-pine/25' },
  warn: { value: 'text-amber-warm', accent: 'bg-amber-warm' },
  danger: { value: 'text-danger', accent: 'bg-danger' },
};

export function StatCard({ label, value, hint, tone = 'default' }: StatCardProps) {
  const tones = STAT_TONES[tone];
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-3.5 shadow-card">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 ${tones.accent}`} />
      <p className="hl-eyebrow text-ink-muted">{label}</p>
      <p className={`hl-num mt-1.5 text-2xl leading-none font-semibold ${tones.value}`}>{value}</p>
      {hint ? <p className="mt-1.5 text-[11px] leading-4 text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export interface PageControlsProps {
  page: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
}

export function PageControls({ page, total, limit, onPageChange }: PageControlsProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
      <p className="text-[11.5px] text-ink-muted">
        Page <span className="hl-num font-semibold text-ink-secondary">{page}</span> of{' '}
        <span className="hl-num font-semibold text-ink-secondary">{totalPages}</span> ·{' '}
        <span className="hl-num font-semibold text-ink-secondary">{total}</span> record
        {total === 1 ? '' : 's'}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className={secondaryButtonClass}
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className={secondaryButtonClass}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-[11.5px] leading-5 font-semibold text-danger"
    >
      <span
        aria-hidden="true"
        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger"
      />
      {message}
    </p>
  );
}

export function SuccessMessage({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-trust-line bg-trust-soft px-3 py-2 text-[11.5px] leading-5 font-semibold text-trust"
    >
      <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  );
}
