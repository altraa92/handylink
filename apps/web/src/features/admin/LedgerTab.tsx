import { Fragment, useState } from 'react';
import { useAdminLedger } from './api';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import {
  DeltaBadge,
  SectionCard,
  formatDateTime,
  formatMoney,
  secondaryButtonClass,
} from './ui';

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
      <SectionCard
        title="Live Balance Equation"
        description="booking_cash_clearing = escrow_held_liability + provider_payable_total + payouts_disbursed + platform_fee_revenue + refunds_paid − platform_dispute_loss"
        actions={<DeltaBadge deltaMinor={balance.deltaMinor} suffix="(Balanced)" />}
        tone={bookingBalanced ? 'success' : 'danger'}
      >
        <div className="rounded-xl border border-slate-200 bg-white/80 p-4">
          <p className="text-xs font-semibold leading-relaxed text-slate-700">
            Booking Cash Inflow = Escrow Held + Provider Payable + Payouts Disbursed + Platform Fees
            + Refunds Paid − Dispute Loss
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            <div className="rounded-lg bg-indigo-50 p-2.5 ring-1 ring-inset ring-indigo-200">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                Booking Cash Inflow
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-indigo-900">
                {formatMoney(balance.bookingCashInflowMinor)}
              </p>
            </div>
            {EQUATION_TERMS.map((term) => (
              <div key={term.key} className="rounded-lg bg-slate-50 p-2.5 ring-1 ring-inset ring-slate-200">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {term.sign} {term.label}
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {formatMoney(equationValues[term.key])}
                </p>
              </div>
            ))}
          </div>
        </div>

        {bookingBalanced ? (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-bold text-emerald-900">
              Delta = {formatMoney(0)} (Balanced)
            </p>
            <p className="text-xs text-emerald-800">
              Verified across every immutable booking ledger entry.
            </p>
          </div>
        ) : (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3"
          >
            <p className="text-sm font-bold text-rose-900">
              Ledger Imbalance — Delta = {formatMoney(balance.deltaMinor)}
            </p>
            <p className="mt-1 text-xs text-rose-800">
              The booking equation does not balance. Freeze payouts and investigate the latest ledger
              transactions before continuing.
            </p>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Subscription Cash / Revenue"
        description="Subscription cash clearing is isolated from booking cash so the booking equation always holds."
        actions={<DeltaBadge deltaMinor={balance.subscriptionDeltaMinor} suffix="(Balanced)" />}
        tone={subscriptionBalanced ? 'default' : 'danger'}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Subscription Cash Inflow
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(balance.subscriptionCashInflowMinor)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Subscription Revenue
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-slate-900">
              {formatMoney(balance.subscriptionRevenueMinor)}
            </p>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              subscriptionBalanced
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-rose-200 bg-rose-50'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Subscription Delta
            </p>
            <p
              className={`mt-1 font-mono text-sm font-bold ${
                subscriptionBalanced ? 'text-emerald-800' : 'text-rose-800'
              }`}
            >
              {formatMoney(balance.subscriptionDeltaMinor)}
              {subscriptionBalanced ? ' (Balanced)' : ' — Imbalance'}
            </p>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Recent Immutable Ledger Transactions"
        description="Append-only transactions with their double-entry debit/credit legs. Expand a row to inspect each leg."
        actions={
          <span className="text-xs font-semibold text-slate-500">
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
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Reference
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Description
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Legs
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTransactions.map((transaction) => {
                  const expanded = expandedIds.has(transaction.id);
                  return (
                    <Fragment key={transaction.id}>
                      <tr className="align-top hover:bg-slate-50">
                        <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                          {formatDateTime(transaction.createdAt)}
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                            {transaction.referenceType}
                          </span>
                          <p className="mt-1 font-mono text-[10px] text-slate-500">
                            {transaction.referenceId.slice(0, 8)}…
                          </p>
                        </td>
                        <td className="px-3 py-3 text-slate-800">{transaction.description}</td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                          {transaction.entries.length}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => toggleTransaction(transaction.id)}
                            aria-expanded={expanded}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {expanded ? 'Hide legs' : 'Show legs'}
                            <svg
                              className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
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
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-3 py-3">
                            <div className="rounded-xl border border-slate-200 bg-white p-3">
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                                <span className="font-mono">
                                  idempotency: {transaction.idempotencyKey}
                                </span>
                                <span className="font-mono">
                                  tx: {transaction.id}
                                </span>
                              </div>
                              <table className="min-w-full divide-y divide-slate-100 text-left text-[11px]">
                                <thead>
                                  <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                                    <th scope="col" className="py-1.5 pr-3 font-semibold">
                                      Account
                                    </th>
                                    <th scope="col" className="py-1.5 pr-3 font-semibold">
                                      Direction
                                    </th>
                                    <th scope="col" className="py-1.5 text-right font-semibold">
                                      Amount
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50">
                                  {transaction.entries.map((leg, index) => (
                                    <tr key={`${transaction.id}-leg-${index}`}>
                                      <td className="py-1.5 pr-3 font-mono text-slate-800">
                                        {leg.accountCode}
                                      </td>
                                      <td className="py-1.5 pr-3">
                                        <span
                                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ring-1 ring-inset ${
                                            leg.direction === 'debit'
                                              ? 'bg-sky-50 text-sky-800 ring-sky-200'
                                              : 'bg-violet-50 text-violet-800 ring-violet-200'
                                          }`}
                                        >
                                          {leg.direction}
                                        </span>
                                      </td>
                                      <td className="py-1.5 text-right font-mono font-semibold text-slate-900">
                                        {formatMoney(leg.amountMinor)}
                                      </td>
                                    </tr>
                                  ))}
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
