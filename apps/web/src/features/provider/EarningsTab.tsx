import { formatMinorUsd } from '@handylink/shared';
import { useState } from 'react';
import { apiDownloadText } from '../../api/client';
import { IconLock } from '../../components/BrandSvg';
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
    <div className="space-y-5">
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
              <div className="hl-blueprint-dark relative overflow-hidden rounded-2xl p-6 text-surface">
                <span
                  aria-hidden="true"
                  className="absolute right-5 top-5 h-12 w-0.5 rounded-full bg-copper"
                />
                <p className="hl-eyebrow flex items-center gap-2 text-surface/60">
                  <IconLock className="h-3.5 w-3.5" />
                  Available to withdraw
                </p>
                <p
                  className={`hl-num mt-2 text-3xl font-semibold ${
                    payoutsQuery.data.isNegativeBalance === true
                      ? 'text-[#F3C9C3]'
                      : 'text-surface'
                  }`}
                >
                  {formatMinorUsd(payoutsQuery.data.payableBalanceMinor)}
                </p>
                <p className="mt-2 text-xs text-surface/60">
                  Currency: {payoutsQuery.data.currency} · Payouts are disbursed by HandyLink admins.
                </p>
              </div>

              {payoutsQuery.data.isNegativeBalance === true ? (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl border-2 border-danger-line bg-danger-soft p-5 text-danger"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger text-[15px] font-bold text-surface">
                      !
                    </span>
                    <div>
                      <h3 className="text-sm font-bold">Negative Balance Notice</h3>
                      <p className="mt-1 text-[13px] leading-relaxed">
                        Your payable balance is below zero, most likely due to a dispute clawback
                        after an escrow release. Future earnings will be automatically offset to
                        cover this deficit <strong>before the next payout</strong> is disbursed. You
                        will not receive a payout until the balance is positive again.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </SectionCard>

            <SectionCard title="Payout history" description="All disbursements processed for your account.">
              {payouts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-linen/40 px-4 py-8 text-center text-[13px] text-ink-muted">
                  No payouts have been processed yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-line bg-linen/60 text-[11px] uppercase tracking-wider text-ink-muted">
                        <th className="py-2 pr-4 font-bold">Date</th>
                        <th className="py-2 pr-4 font-bold">Amount</th>
                        <th className="py-2 pr-4 font-bold">Status</th>
                        <th className="py-2 pr-4 font-bold">Rail</th>
                        <th className="py-2 pr-4 font-bold">Paid at</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {payouts.map((payout) => (
                        <tr key={payout.id} className="transition hover:bg-linen/40">
                          <td className="hl-num py-3 pr-4 text-ink-secondary">
                            {formatUtcTimestamp(payout.createdAt)}
                          </td>
                          <td className="hl-num py-3 pr-4 font-semibold text-ink">
                            {formatMinorUsd(payout.amountMinor)}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge status={payout.status} />
                          </td>
                          <td className="py-3 pr-4 text-ink-secondary">{payout.paymentProvider}</td>
                          <td className="hl-num py-3 pr-4 text-ink-secondary">
                            {formatUtcTimestamp(payout.paidAt)}
                          </td>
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
