import {
  calculateCancellationSplit,
  FEE_BPS_BY_PLAN,
  formatMinorUsd,
} from '@handylink/shared';
import { useState } from 'react';
import { ApiClientError } from '../../api/client';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import {
  formatBookingDateTime,
  useCancelBookingMutation,
  useCustomerBookingDetail,
  type CustomerBookingListItemDto,
} from './api';
import { ModalShell } from './ModalShell';

export interface CancelModalProps {
  booking: CustomerBookingListItemDto;
  onClose: () => void;
  onCanceled: (message: string) => void;
}

export function CancelModal({ booking, onClose, onCanceled }: CancelModalProps) {
  const detailQuery = useCustomerBookingDetail(booking.id);
  const cancelMutation = useCancelBookingMutation();
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = detailQuery.data?.booking;
  const isUnpaidHold =
    booking.status === 'held' || booking.status === 'payment_pending_review';

  const hoursUntilStart = Math.max(
    0,
    (Date.parse(booking.startsAt) - Date.now()) / 3_600_000,
  );

  const split =
    detail && !isUnpaidHold
      ? calculateCancellationSplit(
          detail.priceMinor,
          detail.platformFeeBps ?? FEE_BPS_BY_PLAN.free,
          detail.cancellationPolicySnapshot,
          (Date.parse(detail.startsAt) - Date.now()) / 3_600_000,
        )
      : null;

  const handleConfirmCancel = async () => {
    setActionError(null);
    try {
      const res = await cancelMutation.mutateAsync(booking.id);
      const refundText =
        res.refundMinor > 0
          ? `Refund of ${formatMinorUsd(res.refundMinor)} initiated.`
          : 'No refund applicable or no payment captured.';
      onCanceled(`Booking ${booking.bookingCode} canceled. ${refundText}`);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to cancel this booking right now.');
      }
    }
  };

  return (
    <ModalShell
      eyebrow="Cancellation & refund"
      title="Cancel Booking"
      subtitle={`Booking ${booking.bookingCode} · ${formatBookingDateTime(
        booking.startsAt,
        booking.customerTimezone,
      )}`}
      onClose={onClose}
    >
      {detailQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : detailQuery.isError || !detail ? (
        <ErrorState
          message={detailQuery.error?.message ?? 'Could not load cancellation policy details.'}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-4">
          {isUnpaidHold ? (
            <div className="rounded-xl border border-line bg-linen/60 p-4 text-sm text-ink-secondary">
              <p className="font-bold text-ink">Release Reservation Hold</p>
              <p className="mt-1 leading-6">
                This booking has not been confirmed in escrow yet. Canceling will release the slot
                with <strong className="hl-num text-ink">{formatMinorUsd(0)}</strong> charged.
              </p>
            </div>
          ) : split ? (
            <div className="overflow-hidden rounded-xl border border-line bg-linen/60 text-sm">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <span className="hl-eyebrow text-ink-muted">Refund preview</span>
                <span className="hl-num text-xs font-semibold text-ink-secondary">
                  {hoursUntilStart.toFixed(1)} hrs until start
                </span>
              </div>

              <dl className="divide-y divide-line bg-surface px-4">
                <div className="flex items-center justify-between py-3">
                  <dt className="text-ink-secondary">Original Escrow Total</dt>
                  <dd className="hl-num font-bold text-ink">
                    {formatMinorUsd(detail.priceMinor)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="font-bold text-trust">Estimated Refund to You</dt>
                  <dd className="hl-num text-base font-extrabold text-trust">
                    {formatMinorUsd(split.refundMinor)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5 text-xs text-ink-muted">
                  <dt>Retained Cancellation Fee (Provider + Platform)</dt>
                  <dd className="hl-num font-semibold">{formatMinorUsd(split.nonRefundedMinor)}</dd>
                </div>
              </dl>

              <p className="border-t border-line bg-linen/40 px-4 py-2.5 text-xs leading-5 text-ink-secondary">
                Policy snapshot: 100% refund ≥{' '}
                <span className="hl-num font-semibold text-ink">
                  {detail.cancellationPolicySnapshot.fullRefundHours}h
                </span>{' '}
                before start ·{' '}
                <span className="hl-num font-semibold text-ink">
                  {(detail.cancellationPolicySnapshot.partialRefundBps / 100).toFixed(0)}%
                </span>{' '}
                refund ≥{' '}
                <span className="hl-num font-semibold text-ink">
                  {detail.cancellationPolicySnapshot.partialRefundHours}h
                </span>{' '}
                before start · 0% refund inside{' '}
                <span className="hl-num font-semibold text-ink">
                  {detail.cancellationPolicySnapshot.partialRefundHours}h
                </span>
                .
              </p>
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {actionError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2.5 border-t border-line pt-4">
            <button type="button" onClick={onClose} className="hl-btn-secondary">
              Keep Booking
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCancel()}
              disabled={cancelMutation.isPending}
              className="inline-flex items-center justify-center rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-danger/90 disabled:opacity-55"
            >
              {cancelMutation.isPending ? 'Canceling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
