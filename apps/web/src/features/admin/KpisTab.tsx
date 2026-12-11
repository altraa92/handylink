import { useAdminKpis } from './api';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { EscrowShieldSvg, IconCheck, IconLock } from '../../components/BrandSvg';
import { DeltaBadge, SectionCard, formatMoney } from './ui';
import type { ReactNode } from 'react';

/* --------------------------------------------------------------------------
   Console KPI glyphs — 1.5px linework, currentColor.
   -------------------------------------------------------------------------- */

const glyph = (className: string) => ({
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true,
});

function IconUsersGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <circle cx="7.6" cy="7.4" r="2.8" />
      <path d="M2.6 16c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" />
      <path d="M13.2 4.9a2.6 2.6 0 0 1 0 5M14.4 12.4c1.6.4 2.7 1.6 3.1 3.6" />
    </svg>
  );
}

function IconToolsGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M13.4 2.8a3.6 3.6 0 0 0-4.8 4.6L3 13l4 4 5.6-5.6a3.6 3.6 0 0 0 4.6-4.8l-2.3 2.3-2.4-.6-.6-2.4z" />
    </svg>
  );
}

function IconIdGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <rect x="2.4" y="4.6" width="15.2" height="10.8" rx="2.2" />
      <circle cx="7" cy="9.2" r="1.7" />
      <path d="M4.5 13.2c.5-1.3 1.5-2 2.5-2s2 .7 2.5 2M11.4 8.4h4.2M11.4 11.2h4.2" />
    </svg>
  );
}

function IconCalendarGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <rect x="3" y="4.4" width="14" height="12.2" rx="2" />
      <path d="M3 8.4h14M6.8 2.8v3M13.2 2.8v3" />
      <path d="M6.6 11.6h2.2M11.2 11.6h2.2M6.6 14h2.2" />
    </svg>
  );
}

function IconScaleGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M10 3v13.4M6.2 16.6h7.6M4 6.4h12" />
      <path d="M4 6.4 6.4 11h-4.8zM16 6.4 13.6 11h4.8z" />
    </svg>
  );
}

function IconAntennaGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <circle cx="10" cy="10" r="2.2" />
      <path d="M10 3.4a6.6 6.6 0 0 1 5.7 3.3M6.6 15.4A6.6 6.6 0 0 1 3.7 9M15.4 13.4a6.6 6.6 0 0 1-5.7 3.2" />
      <circle cx="15.8" cy="7" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.2" cy="13.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="9.6" cy="16.4" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

type KpiTone = 'default' | 'warn' | 'danger' | 'trust';

const KPI_TONES: Record<KpiTone, { badge: string; accent: string; value: string }> = {
  default: {
    badge: 'border-pine-mist/70 bg-pine-soft text-pine',
    accent: 'bg-pine/25',
    value: 'text-ink',
  },
  warn: {
    badge: 'border-amber-line bg-amber-soft text-amber-warm',
    accent: 'bg-amber-warm',
    value: 'text-amber-warm',
  },
  danger: {
    badge: 'border-danger-line bg-danger-soft text-danger',
    accent: 'bg-danger',
    value: 'text-danger',
  },
  trust: {
    badge: 'border-trust-line bg-trust-soft text-trust',
    accent: 'bg-trust',
    value: 'text-ink',
  },
};

interface KpiTileProps {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tone?: KpiTone;
}

function KpiTile({ label, value, hint, icon, tone = 'default' }: KpiTileProps) {
  const tones = KPI_TONES[tone];
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-3 shadow-card">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 ${tones.accent}`} />
      <div className="flex items-start justify-between gap-2">
        <p className="hl-eyebrow text-ink-muted">{label}</p>
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${tones.badge}`}
        >
          {icon}
        </span>
      </div>
      <p className={`hl-num mt-1.5 text-2xl leading-none font-semibold ${tones.value}`}>
        {value.toLocaleString('en-US')}
      </p>
      <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">{hint}</p>
    </div>
  );
}

interface LedgerTileProps {
  label: string;
  value: string;
  sign?: string;
  emphasis?: boolean;
}

function LedgerTile({ label, value, sign, emphasis = false }: LedgerTileProps) {
  return (
    <div
      className={`rounded-lg border px-2.5 py-2 ${
        emphasis ? 'border-copper/45 bg-copper/15' : 'border-white/10 bg-white/[0.04]'
      }`}
    >
      <p className={`hl-eyebrow ${emphasis ? 'text-copper-line' : 'text-pine-mist'}`}>
        {sign ? `${sign} ` : ''}
        {label}
      </p>
      <p className="hl-num mt-0.5 text-[13px] leading-5 font-semibold text-canvas">{value}</p>
    </div>
  );
}

function DarkDeltaBadge({ deltaMinor }: { deltaMinor: number }) {
  const balanced = deltaMinor === 0;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] leading-4 font-bold ${
        balanced
          ? 'border-trust-line/40 bg-trust/20 text-trust-line'
          : 'border-danger-line/40 bg-danger/25 text-danger-line'
      }`}
    >
      {balanced ? (
        <IconCheck className="h-3.5 w-3.5" />
      ) : (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-danger-line" />
      )}
      <span className="hl-num">Delta = {formatMoney(deltaMinor)}</span>
      <span className={balanced ? 'text-trust-line/85' : 'text-danger-line/85'}>
        {balanced ? '(Balanced)' : '— Imbalance'}
      </span>
    </span>
  );
}

export function KpisTab() {
  const kpisQuery = useAdminKpis();

  if (kpisQuery.isPending) {
    return <LoadingSkeleton variant="card" rows={6} />;
  }

  if (kpisQuery.isError) {
    return (
      <ErrorState
        title="Could not load admin KPIs"
        message={kpisQuery.error.message}
        onRetry={() => {
          void kpisQuery.refetch();
        }}
      />
    );
  }

  const kpis = kpisQuery.data;
  if (!kpis) {
    return <EmptyState title="No KPI data" description="The admin KPI endpoint returned no data." />;
  }

  const ledger = kpis.ledger;
  const deltaIsZero = ledger.deltaMinor === 0;

  return (
    <div className="space-y-4">
      <section aria-label="Platform KPIs" className="space-y-2">
        <div className="flex items-end justify-between gap-3">
          <p className="hl-eyebrow text-ink-muted">Live platform snapshot</p>
          <span className="text-[10.5px] text-ink-faint">Admin scope · refreshed on load</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile
            label="Total Users"
            value={kpis.totalUsers}
            hint="Registered accounts"
            icon={<IconUsersGlyph className="h-3.5 w-3.5" />}
          />
          <KpiTile
            label="Providers"
            value={kpis.totalProviders}
            hint="Active trade profiles"
            icon={<IconToolsGlyph className="h-3.5 w-3.5" />}
          />
          <KpiTile
            label="Pending KYC"
            value={kpis.pendingKycCount}
            hint="Awaiting manual review"
            tone={kpis.pendingKycCount > 0 ? 'warn' : 'default'}
            icon={<IconIdGlyph className="h-3.5 w-3.5" />}
          />
          <KpiTile
            label="Total Bookings"
            value={kpis.totalBookings}
            hint="All-time bookings"
            icon={<IconCalendarGlyph className="h-3.5 w-3.5" />}
          />
          <KpiTile
            label="Open Disputes"
            value={kpis.openDisputesCount}
            hint="Needs adjudication"
            tone={kpis.openDisputesCount > 0 ? 'danger' : 'default'}
            icon={<IconScaleGlyph className="h-3.5 w-3.5" />}
          />
          <KpiTile
            label="Dead Letters"
            value={kpis.deadLetterWebhooksCount}
            hint="Webhooks awaiting replay"
            tone={kpis.deadLetterWebhooksCount > 0 ? 'danger' : 'default'}
            icon={<IconAntennaGlyph className="h-3.5 w-3.5" />}
          />
        </div>
      </section>

      {deltaIsZero ? (
        <section className="hl-blueprint-dark relative overflow-hidden rounded-2xl border border-pine-hover shadow-lift">
          <div className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06]">
                <EscrowShieldSvg className="h-9 w-9" />
              </span>
              <div>
                <p className="hl-eyebrow text-pine-mist">Double-entry integrity</p>
                <h2 className="mt-1 text-base leading-6 font-bold text-canvas">
                  Live Ledger Health
                </h2>
                <p className="mt-1 max-w-xl text-[11.5px] leading-5 text-pine-mist">
                  Booking cash inflow equals escrow held, provider payables, payouts, platform fees,
                  refunds and dispute loss — verified across every immutable entry.
                </p>
              </div>
            </div>
            <DarkDeltaBadge deltaMinor={ledger.deltaMinor} />
          </div>
          <div className="grid grid-cols-2 gap-2 px-5 pb-4 sm:grid-cols-3 xl:grid-cols-4">
            <LedgerTile
              label="Booking Cash Inflow"
              value={formatMoney(ledger.bookingCashInflowMinor)}
              emphasis
            />
            <LedgerTile label="Escrow Held" value={formatMoney(ledger.escrowHeldMinor)} sign="+" />
            <LedgerTile
              label="Provider Payable"
              value={formatMoney(ledger.providerPayableTotalMinor)}
              sign="+"
            />
            <LedgerTile
              label="Payouts Disbursed"
              value={formatMoney(ledger.payoutsDisbursedMinor)}
              sign="+"
            />
            <LedgerTile
              label="Platform Fees"
              value={formatMoney(ledger.platformFeeRevenueMinor)}
              sign="+"
            />
            <LedgerTile label="Refunds Paid" value={formatMoney(ledger.refundsPaidMinor)} sign="+" />
            <LedgerTile
              label="Dispute Loss"
              value={formatMoney(ledger.disputeLossMinor)}
              sign="−"
            />
          </div>
        </section>
      ) : (
        <section
          role="alert"
          className="relative overflow-hidden rounded-2xl border border-danger-line bg-danger-soft p-5 shadow-card"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-danger-line bg-surface">
                <EscrowShieldSvg className="h-9 w-9" />
              </span>
              <div>
                <p className="hl-eyebrow text-danger">Integrity breach</p>
                <h2 className="mt-1 text-base leading-6 font-bold text-danger">
                  Ledger Imbalance Detected
                </h2>
                <p className="mt-1 max-w-xl text-[11.5px] leading-5 text-danger/85">
                  Booking double-entry delta is {formatMoney(ledger.deltaMinor)}. Freeze payouts and
                  investigate the Live Ledger Viewer immediately.
                </p>
              </div>
            </div>
            <DeltaBadge deltaMinor={ledger.deltaMinor} />
          </div>
        </section>
      )}

      <SectionCard
        title="Ledger Account Snapshot"
        description="Account balances backing the platform-level delta check. Every figure is exact integer minor units."
        actions={<DeltaBadge deltaMinor={ledger.deltaMinor} />}
      >
        <div className="rounded-xl border border-line bg-linen/50 px-3.5 py-2.5">
          <p className="hl-eyebrow text-ink-muted">Booking equation</p>
          <p className="hl-num mt-1 text-[11px] leading-5 text-ink-secondary">
            Booking Cash Inflow = Escrow Held + Provider Payable + Payouts Disbursed + Platform Fees
            + Refunds Paid − Dispute Loss
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          <div className="rounded-xl border border-copper-line bg-copper-soft p-3">
            <dt className="hl-eyebrow text-copper">Booking Cash Inflow</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(ledger.bookingCashInflowMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Escrow Held</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(ledger.escrowHeldMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Provider Payable</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(ledger.providerPayableTotalMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Payouts Disbursed</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(ledger.payoutsDisbursedMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Platform Fees</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-trust">
              {formatMoney(ledger.platformFeeRevenueMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Refunds Paid</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(ledger.refundsPaidMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <dt className="hl-eyebrow text-ink-muted">Dispute Loss</dt>
            <dd className="hl-num mt-1 text-sm leading-5 font-semibold text-danger">
              {formatMoney(ledger.disputeLossMinor)}
            </dd>
          </div>
          <div
            className={`rounded-xl border p-3 shadow-card ${
              deltaIsZero ? 'border-trust-line bg-trust-soft' : 'border-danger-line bg-danger-soft'
            }`}
          >
            <dt className={`hl-eyebrow ${deltaIsZero ? 'text-trust' : 'text-danger'}`}>
              Booking Delta
            </dt>
            <dd
              className={`hl-num mt-1 flex items-center gap-1.5 text-sm leading-5 font-semibold ${
                deltaIsZero ? 'text-trust' : 'text-danger'
              }`}
            >
              {deltaIsZero ? <IconCheck className="h-3.5 w-3.5" /> : null}
              {formatMoney(ledger.deltaMinor)}
              {deltaIsZero ? ' (Balanced)' : ' — Imbalance'}
            </dd>
          </div>
        </dl>
        <p className="mt-3 flex items-center gap-1.5 text-[10.5px] leading-4 text-ink-muted">
          <IconLock className="h-3.5 w-3.5 text-trust" />
          Ledger tables are append-only; corrections are posted as compensating entries, never edits.
        </p>
      </SectionCard>
    </div>
  );
}
