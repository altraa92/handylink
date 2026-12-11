import { formatMinorUsd } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-slate-100';

export const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50';

export const successButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50';

export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return formatMinorUsd(Math.trunc(value));
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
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

export function SectionCard({
  title,
  description,
  actions,
  children,
  className = '',
  tone = 'default',
}: SectionCardProps) {
  const toneClass =
    tone === 'danger'
      ? 'border-rose-200 bg-rose-50/60'
      : tone === 'success'
        ? 'border-emerald-200 bg-emerald-50/60'
        : 'border-slate-200 bg-white';
  return (
    <section className={`rounded-2xl border p-5 shadow-xs ${toneClass} ${className}`}>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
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
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
        active
          ? 'bg-indigo-600 text-white ring-indigo-600'
          : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
      }`}
    >
      {label}
      {count !== undefined ? (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
            active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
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
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${
        balanced
          ? 'bg-emerald-100 text-emerald-800 ring-emerald-300'
          : 'bg-rose-100 text-rose-800 ring-rose-300'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${balanced ? 'bg-emerald-500' : 'bg-rose-500'}`}
      />
      Delta = {formatMoney(deltaMinor)} {balanced ? suffix : '— Imbalance'}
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
}

export function Modal({ title, description, onClose, children, footer, wide }: ModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${
          wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {description ? <p className="mt-1 text-xs text-slate-600">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}

export function FormField({ label, htmlFor, hint, children }: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[11px] leading-relaxed text-slate-500">{hint}</p> : null}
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
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        {label}
        {required ? <span className="ml-0.5 text-rose-600">*</span> : null}
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-slate-500">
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
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            minor
          </span>
        </div>
      </div>
      {hint ? <p className="text-[11px] leading-relaxed text-slate-500">{hint}</p> : null}
    </div>
  );
}

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'warn' | 'danger';
}

export function StatCard({ label, value, hint, tone = 'default' }: StatCardProps) {
  const valueTone =
    tone === 'danger'
      ? 'text-rose-700'
      : tone === 'warn'
        ? 'text-amber-700'
        : 'text-slate-900';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${valueTone}`}>{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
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
      <p className="text-xs text-slate-500">
        Page {page} of {totalPages} · {total} record{total === 1 ? '' : 's'}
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
    <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
      {message}
    </p>
  );
}

export function SuccessMessage({ message }: { message: string }) {
  return (
    <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
      {message}
    </p>
  );
}
