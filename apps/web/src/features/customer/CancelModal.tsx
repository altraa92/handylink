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
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">Release Reservation Hold</p>
              <p className="mt-1">
                This booking has not been confirmed in escrow yet. Canceling will release the slot
                with <strong>{formatMinorUsd(0)}</strong> charged.
              </p>
            </div>
          ) : split ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">Refund Preview</span>
                <span className="text-xs text-slate-500">
                  {hoursUntilStart.toFixed(1)} hrs until start
                </span>
              </div>

              <dl className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Original Escrow Total</dt>
                  <dd className="font-medium text-slate-900">
                    {formatMinorUsd(detail.priceMinor)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="font-semibold text-emerald-800">Estimated Refund to You</dt>
                  <dd className="font-bold text-emerald-700">
                    {formatMinorUsd(split.refundMinor)}
                  </dd>
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <dt>Retained Cancellation Fee (Provider + Platform)</dt>
                  <dd>{formatMinorUsd(split.nonRefundedMinor)}</dd>
                </div>
              </dl>

              <p className="border-t border-slate-200 pt-2.5 text-xs text-slate-600">
                Policy snapshot: 100% refund ≥ {detail.cancellationPolicySnapshot.fullRefundHours}h
                before start · {(detail.cancellationPolicySnapshot.partialRefundBps / 100).toFixed(0)}
                % refund ≥ {detail.cancellationPolicySnapshot.partialRefundHours}h before start · 0%
                refund inside {detail.cancellationPolicySnapshot.partialRefundHours}h.
              </p>
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {actionError}
            </div>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Keep Booking
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCancel()}
              disabled={cancelMutation.isPending}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
            >
              {cancelMutation.isPending ? 'Canceling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
