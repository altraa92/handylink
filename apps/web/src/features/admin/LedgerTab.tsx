import { Fragment, useState } from 'react';
import { useAdminLedger } from './api';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { IconCheck } from '../../components/BrandSvg';
import {
  DeltaBadge,
  SectionCard,
  formatDateTime,
  formatMoney,
  secondaryButtonClass,
  tableActionClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui';

const BOOKING_EQUATION_LABEL =
  'Booking Cash Inflow = Escrow Held + Provider Payable + Payouts Disbursed + Platform Fees + Refunds Paid − Dispute Loss';

const EQUATION_TERMS: Array<{ key: keyof EquationValues; label: string; sign: string }> = [
  { key: 'escrowHeldMinor', label: 'Escrow Held', sign: '+' },
  { key: 'providerPayableTotalMinor', label: 'Provider Payable', sign: '+' },
  { key: 'payoutsDisbursedMinor', label: 'Payouts Disbursed', sign: '+' },
  { key: 'platformFeeRevenueMinor', label: 'Platform Fees', sign: '+' },
  { key: 'refundsPaidMinor', label: 'Refunds Paid', sign: '+' },
  { key: 'disputeLossMinor', label: 'Dispute Loss', sign: '−' },
];

interface EquationValues {
  escrowHeldMinor: number;
  providerPayableTotalMinor: number;
  payoutsDisbursedMinor: number;
  platformFeeRevenueMinor: number;
  refundsPaidMinor: number;
  disputeLossMinor: number;
}

function DarkDeltaBadge({ deltaMinor }: { deltaMinor: number }) {
  const balanced = deltaMinor === 0;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] leading-4 font-bold ${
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

export function LedgerTab() {
  const ledgerQuery = useAdminLedger();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleTransaction = (transactionId: string) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(transactionId)) next.delete(transactionId);
      else next.add(transactionId);
      return next;
    });
  };

  if (ledgerQuery.isPending) {
    return <LoadingSkeleton rows={6} />;
  }

  if (ledgerQuery.isError) {
    return (
      <ErrorState
        title="Could not load the ledger"
        message={ledgerQuery.error.message}
        onRetry={() => {
          void ledgerQuery.refetch();
        }}
      />
    );
  }

  const balance = ledgerQuery.data?.balance;
  const transactions = ledgerQuery.data?.transactions ?? [];

  if (!balance) {
    return <EmptyState title="No ledger data" description="The ledger endpoint returned no balance report." />;
  }

  const bookingBalanced = balance.deltaMinor === 0;
  const subscriptionBalanced = balance.subscriptionDeltaMinor === 0;
  const equationValues: EquationValues = {
    escrowHeldMinor: balance.escrowHeldMinor,
    providerPayableTotalMinor: balance.providerPayableTotalMinor,
    payoutsDisbursedMinor: balance.payoutsDisbursedMinor,
    platformFeeRevenueMinor: balance.platformFeeRevenueMinor,
    refundsPaidMinor: balance.refundsPaidMinor,
    disputeLossMinor: balance.disputeLossMinor,
  };
  const recentTransactions = transactions.slice().reverse();

  return (
    <div className="space-y-4">
      <section className="hl-blueprint-dark relative overflow-hidden rounded-2xl border border-pine-hover shadow-lift">
        <div className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="hl-eyebrow text-pine-mist">Accounting identity · booking cash clearing</p>
            <h2 className="mt-1 text-base leading-6 font-bold text-canvas">
              Double-Entry Equation
            </h2>
            <p className="hl-num mt-1.5 max-w-3xl text-[11.5px] leading-5 text-pine-mist">
              {BOOKING_EQUATION_LABEL}
            </p>
          </div>
          <DarkDeltaBadge deltaMinor={balance.deltaMinor} />
        </div>

        <div className="grid grid-cols-2 gap-2 px-5 pb-4 sm:grid-cols-3 xl:grid-cols-7">
          <div className="rounded-lg border border-copper/45 bg-copper/15 px-2.5 py-2">
            <p className="hl-eyebrow text-copper-line">Booking Cash Inflow</p>
            <p className="hl-num mt-0.5 text-[13px] leading-5 font-semibold text-canvas">
              {formatMoney(balance.bookingCashInflowMinor)}
            </p>
          </div>
          {EQUATION_TERMS.map((term) => (
            <div
              key={term.key}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2"
            >
              <p className="hl-eyebrow text-pine-mist">
                {term.sign} {term.label}
              </p>
              <p className="hl-num mt-0.5 text-[13px] leading-5 font-semibold text-canvas">
                {formatMoney(equationValues[term.key])}
              </p>
            </div>
          ))}
        </div>

        {bookingBalanced ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/10 bg-black/10 px-5 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-trust-line">
              <IconCheck className="h-3.5 w-3.5" />
              Delta = {formatMoney(0)} (Balanced)
            </span>
            <span className="text-[10.5px] text-pine-mist">
              Verified across every immutable booking ledger entry.
            </span>
          </div>
        ) : (
          <div
            role="alert"
            className="flex flex-col gap-1 border-t border-danger-line/30 bg-danger/20 px-5 py-2.5"
          >
            <span className="text-[11px] font-bold text-danger-line">
              Ledger Imbalance — Delta = {formatMoney(balance.deltaMinor)}
            </span>
            <span className="text-[10.5px] text-danger-line/85">
              The booking equation does not balance. Freeze payouts and investigate the latest ledger
              transactions before continuing.
            </span>
          </div>
        )}
      </section>

      <SectionCard
        title="Subscription Cash / Revenue"
        description="Subscription cash clearing is isolated from booking cash so the booking equation always holds."
        actions={<DeltaBadge deltaMinor={balance.subscriptionDeltaMinor} suffix="(Balanced)" />}
        tone={subscriptionBalanced ? 'default' : 'danger'}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <p className="hl-eyebrow text-ink-muted">Subscription Cash Inflow</p>
            <p className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(balance.subscriptionCashInflowMinor)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
            <p className="hl-eyebrow text-ink-muted">Subscription Revenue</p>
            <p className="hl-num mt-1 text-sm leading-5 font-semibold text-ink">
              {formatMoney(balance.subscriptionRevenueMinor)}
            </p>
          </div>
          <div
            className={`rounded-xl border p-3 shadow-card ${
              subscriptionBalanced
                ? 'border-trust-line bg-trust-soft'
                : 'border-danger-line bg-danger-soft'
            }`}
          >
            <p
              className={`hl-eyebrow ${
                subscriptionBalanced ? 'text-trust' : 'text-danger'
              }`}
            >
              Subscription Delta
            </p>
            <p
              className={`hl-num mt-1 flex items-center gap-1.5 text-sm leading-5 font-semibold ${
                subscriptionBalanced ? 'text-trust' : 'text-danger'
              }`}
            >
              {subscriptionBalanced ? <IconCheck className="h-3.5 w-3.5" /> : null}
              {formatMoney(balance.subscriptionDeltaMinor)}
              {subscriptionBalanced ? ' (Balanced)' : ' — Imbalance'}
            </p>
          </div>
        </div>
        <p className="mt-3 text-[10.5px] leading-4 text-ink-muted">
          Plan upgrades post to a dedicated subscription clearing account, never to booking cash.
        </p>
      </SectionCard>

      <SectionCard
        title="Recent Immutable Ledger Transactions"
        description="Append-only journal entries with their double-entry debit / credit legs. Expand a row to inspect each leg and reconcile the transaction."
        actions={
          <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
            {transactions.length} transaction{transactions.length === 1 ? '' : 's'}
          </span>
        }
      >
        {recentTransactions.length === 0 ? (
          <EmptyState
            title="No ledger transactions yet"
            description="Captured bookings, escrow releases, refunds and payouts will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    When
                  </th>
                  <th scope="col" className={thClass}>
                    Reference
                  </th>
                  <th scope="col" className={thClass}>
                    Description
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Legs
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map((transaction) => {
                  const expanded = expandedIds.has(transaction.id);
                  const debitTotal = transaction.entries
                    .filter((leg) => leg.direction === 'debit')
                    .reduce((sum, leg) => sum + leg.amountMinor, 0);
                  const creditTotal = transaction.entries
                    .filter((leg) => leg.direction === 'credit')
                    .reduce((sum, leg) => sum + leg.amountMinor, 0);
                  return (
                    <Fragment key={transaction.id}>
                      <tr className={tableRowClass}>
                        <td className={`${tdClass} whitespace-nowrap`}>
                          <span className="hl-num text-[11px] text-ink-secondary">
                            {formatDateTime(transaction.createdAt)}
                          </span>
                        </td>
                        <td className={tdClass}>
                          <span className="inline-flex rounded-md border border-pine-mist/60 bg-pine-soft px-1.5 py-0.5 text-[10px] font-semibold text-pine">
                            {transaction.referenceType}
                          </span>
                          <p className="hl-num mt-1 text-[10px] text-ink-faint">
                            {transaction.referenceId.slice(0, 8)}…
                          </p>
                        </td>
                        <td className={`${tdClass} max-w-[22rem] text-ink`}>
                          {transaction.description}
                        </td>
                        <td className={`${tdClass} text-right`}>
                          <span className="hl-num text-[11px] font-semibold text-ink-secondary">
                            {transaction.entries.length}
                          </span>
                        </td>
                        <td className={`${tdClass} text-right`}>
                          <button
                            type="button"
                            onClick={() => toggleTransaction(transaction.id)}
                            aria-expanded={expanded}
                            className={tableActionClass}
                          >
                            {expanded ? 'Hide legs' : 'Show legs'}
                            <svg
                              className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={2}
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                      {expanded ? (
                        <tr className="bg-linen/40">
                          <td colSpan={5} className="border-b border-line/60 px-3 py-3">
                            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <p className="hl-eyebrow text-ink-muted">Journal entry legs</p>
                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-ink-faint">
                                  <span className="hl-num">idempotency: {transaction.idempotencyKey}</span>
                                  <span className="hl-num">tx: {transaction.id}</span>
                                </div>
                              </div>
                              <table className={tableClass}>
                                <thead>
                                  <tr>
                                    <th scope="col" className={thClass}>
                                      Account
                                    </th>
                                    <th scope="col" className={`${thClass} text-right`}>
                                      Debit
                                    </th>
                                    <th scope="col" className={`${thClass} text-right`}>
                                      Credit
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {transaction.entries.map((leg, index) => (
                                    <tr
                                      key={`${transaction.id}-leg-${index}`}
                                      className={tableRowClass}
                                    >
                                      <td className={`${tdClass} hl-num text-[11px] text-ink`}>
                                        {leg.accountCode}
                                      </td>
                                      <td className={`${tdClass} hl-num text-right text-[11px]`}>
                                        {leg.direction === 'debit' ? (
                                          <span className="font-semibold text-ink">
                                            {formatMoney(leg.amountMinor)}
                                          </span>
                                        ) : (
                                          <span className="text-ink-faint">—</span>
                                        )}
                                      </td>
                                      <td className={`${tdClass} hl-num text-right text-[11px]`}>
                                        {leg.direction === 'credit' ? (
                                          <span className="font-semibold text-ink">
                                            {formatMoney(leg.amountMinor)}
                                          </span>
                                        ) : (
                                          <span className="text-ink-faint">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                  <tr className="bg-linen/60">
                                    <td className="px-3 py-1.5 text-[10px] font-bold tracking-[0.12em] text-ink-muted uppercase">
                                      Σ Totals
                                    </td>
                                    <td className="hl-num px-3 py-1.5 text-right text-[11px] font-bold text-ink">
                                      {formatMoney(debitTotal)}
                                    </td>
                                    <td className="hl-num px-3 py-1.5 text-right text-[11px] font-bold text-ink">
                                      {formatMoney(creditTotal)}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => {
              void ledgerQuery.refetch();
            }}
            className={secondaryButtonClass}
          >
            Refresh ledger
          </button>
        </div>
      </SectionCard>
    </div>
  );
}
