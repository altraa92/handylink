import { useAdminKpis } from './api';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { DeltaBadge, SectionCard, StatCard, formatMoney } from './ui';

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
    <div className="space-y-6">
      <SectionCard
        title="Platform KPIs"
        description="Live operational snapshot across users, providers, bookings, disputes, KYC and webhook health."
        actions={<DeltaBadge deltaMinor={ledger.deltaMinor} />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Total Users" value={kpis.totalUsers.toLocaleString('en-US')} />
          <StatCard label="Providers" value={kpis.totalProviders.toLocaleString('en-US')} />
          <StatCard
            label="Pending KYC"
            value={kpis.pendingKycCount.toLocaleString('en-US')}
            tone={kpis.pendingKycCount > 0 ? 'warn' : 'default'}
            hint="Provider identities awaiting manual review"
          />
          <StatCard
            label="Total Bookings"
            value={kpis.totalBookings.toLocaleString('en-US')}
          />
          <StatCard
            label="Open Disputes"
            value={kpis.openDisputesCount.toLocaleString('en-US')}
            tone={kpis.openDisputesCount > 0 ? 'danger' : 'default'}
          />
          <StatCard
            label="Dead-Letter Webhooks"
            value={kpis.deadLetterWebhooksCount.toLocaleString('en-US')}
            tone={kpis.deadLetterWebhooksCount > 0 ? 'danger' : 'default'}
          />
        </div>
      </SectionCard>

      {deltaIsZero ? (
        <SectionCard
          title="Live Ledger Balance"
          description="The booking double-entry equation is verified across every immutable ledger entry."
          tone="success"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-emerald-900">Delta = {formatMoney(0)} Balanced</p>
                <p className="text-xs text-emerald-800">
                  Booking cash inflow equals escrow, payables, payouts, fees and refunds.
                </p>
              </div>
            </div>
            <DeltaBadge deltaMinor={0} className="self-start sm:self-auto" />
          </div>
        </SectionCard>
      ) : (
        <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                  />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-rose-900">Ledger Imbalance Detected</p>
                <p className="mt-0.5 text-xs text-rose-800">
                  Booking double-entry delta is {formatMoney(ledger.deltaMinor)}. Investigate the Live
                  Ledger Viewer immediately.
                </p>
              </div>
            </div>
            <DeltaBadge deltaMinor={ledger.deltaMinor} />
          </div>
        </div>
      )}

      <SectionCard
        title="Ledger Account Snapshot"
        description="Account balances backing the platform-level Delta check."
      >
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Booking Cash Inflow
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.bookingCashInflowMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Escrow Held
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.escrowHeldMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Provider Payable
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.providerPayableTotalMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Platform Fees
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.platformFeeRevenueMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Refunds Paid
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.refundsPaidMinor)}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Dispute Loss
            </dt>
            <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(ledger.disputeLossMinor)}
            </dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}
