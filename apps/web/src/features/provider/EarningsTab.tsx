import { formatMinorUsd } from '@handylink/shared';
import { useState } from 'react';
import { apiDownloadText } from '../../api/client';
import { StatusBadge } from '../../components/States';
import { describeError, formatUtcTimestamp, useProviderPayouts } from './api';
import { TabStateView, SectionCard, secondaryButtonClass, type Feedback, FeedbackNotice } from './ui';

/** Triggers a real browser download of the CSV statement returned by the API. */
function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function EarningsTab() {
  const payoutsQuery = useProviderPayouts();
  const payouts = payoutsQuery.data?.payouts ?? [];
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadStatement = async () => {
    setIsDownloading(true);
    try {
      const csv = await apiDownloadText('/api/v1/provider/payouts/statement.csv');
      downloadCsv(csv, 'payout-statement.csv');
      setFeedback({ kind: 'success', text: 'Statement downloaded as payout-statement.csv.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: describeError(error) });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <FeedbackNotice feedback={feedback} />

      <TabStateView
        isLoading={payoutsQuery.isPending}
        isError={payoutsQuery.isError}
        errorMessage={describeError(payoutsQuery.error)}
        onRetry={() => void payoutsQuery.refetch()}
        isEmpty={!payoutsQuery.data}
        emptyTitle="Payout information unavailable"
        emptyDescription="Your earnings overview could not be loaded. Please try again."
        skeletonVariant="detail"
        skeletonRows={2}
      >
        {payoutsQuery.data ? (
          <>
            <SectionCard
              title="Earnings & payouts"
              description="Your payable balance is net of platform fees and any dispute offsets."
              actions={
                <button
                  type="button"
                  className={secondaryButtonClass}
                  disabled={isDownloading}
                  onClick={() => void downloadStatement()}
                >
                  {isDownloading ? 'Preparing…' : 'Download CSV Statement'}
                </button>
              }
            >
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-5">
                <p className="text-sm font-medium text-indigo-900">Available to withdraw</p>
                <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900">
                  {formatMinorUsd(payoutsQuery.data.payableBalanceMinor)}
                </p>
                <p className="mt-1 text-xs text-indigo-800">
                  Currency: {payoutsQuery.data.currency} · Payouts are disbursed by HandyLink admins.
                </p>
              </div>

              {payoutsQuery.data.isNegativeBalance === true ? (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border-2 border-rose-300 bg-rose-50 p-5 text-rose-950"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-200 font-bold text-rose-800">
                      !
                    </span>
                    <div>
                      <h3 className="text-sm font-bold">Negative Balance Notice</h3>
                      <p className="mt-1 text-sm">
                        Your payable balance is below zero, most likely due to a dispute clawback after
                        an escrow release. Future earnings will be automatically offset to cover this
                        deficit <strong>before the next payout</strong> is disbursed. You will not receive
                        a payout until the balance is positive again.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </SectionCard>

            <SectionCard title="Payout history" description="All disbursements processed for your account.">
              {payouts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                  No payouts have been processed yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <th className="py-2 pr-4 font-semibold">Date</th>
                        <th className="py-2 pr-4 font-semibold">Amount</th>
                        <th className="py-2 pr-4 font-semibold">Status</th>
                        <th className="py-2 pr-4 font-semibold">Rail</th>
                        <th className="py-2 pr-4 font-semibold">Paid at</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payouts.map((payout) => (
                        <tr key={payout.id} className="text-slate-700">
                          <td className="py-3 pr-4">{formatUtcTimestamp(payout.createdAt)}</td>
                          <td className="py-3 pr-4 font-medium">
                            {formatMinorUsd(payout.amountMinor)}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge status={payout.status} />
                          </td>
                          <td className="py-3 pr-4">{payout.paymentProvider}</td>
                          <td className="py-3 pr-4">{formatUtcTimestamp(payout.paidAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </>
        ) : null}
      </TabStateView>
    </div>
  );
}
