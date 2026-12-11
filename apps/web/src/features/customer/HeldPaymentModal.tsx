import { formatMinorUsd } from '@handylink/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { CountdownBanner, ErrorState, LoadingSkeleton } from '../../components/States';
import {
  useCustomerBookingDetail,
  useRetryBookingPaymentMutation,
  useUploadManualProofMutation,
  type CheckoutResultDto,
  type CustomerBookingListItemDto,
} from './api';
import { ModalShell } from './ModalShell';

export interface HeldPaymentModalProps {
  booking: CustomerBookingListItemDto;
  onClose: () => void;
  onNotice: (message: string) => void;
}

export function HeldPaymentModal({ booking, onClose, onNotice }: HeldPaymentModalProps) {
  const detailQuery = useCustomerBookingDetail(booking.id);
  const retryMutation = useRetryBookingPaymentMutation();
  const manualProofMutation = useUploadManualProofMutation();

  const [checkout, setCheckout] = useState<CheckoutResultDto | null>(null);
  const [manualBankRef, setManualBankRef] = useState(booking.bookingCode);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = detailQuery.data?.booking;
  const isManualMode =
    checkout?.mode === 'manual_transfer' || detail?.paymentProvider === 'manual';

  const handleRetry = async () => {
    setActionError(null);
    try {
      const res = await retryMutation.mutateAsync(booking.id);
      setCheckout(res.checkout);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to start payment retry right now.');
      }
    }
  };

  const handleManualProofSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const trimmedRef = manualBankRef.trim();
    if (trimmedRef.length < 3) {
      setActionError('Bank transfer reference must be at least 3 characters.');
      return;
    }
    if (!proofFile) {
      setActionError('Please attach your bank transfer proof file.');
      return;
    }
    try {
      await manualProofMutation.mutateAsync({
        bookingId: booking.id,
        manualBankRef: trimmedRef,
        file: proofFile,
      });
      onNotice(
        `Transfer proof submitted for ${booking.bookingCode}. Status is now pending admin review.`,
      );
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Failed to upload transfer proof.');
      }
    }
  };

  return (
    <ModalShell
      title="Complete Held Booking Payment"
      subtitle={`Booking ${booking.bookingCode} · ${formatMinorUsd(booking.priceMinor)}`}
      onClose={onClose}
    >
      {detailQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : detailQuery.isError || !detail ? (
        <ErrorState
          message={detailQuery.error?.message ?? 'Could not load booking payment details.'}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-4">
          {detail.holdExpiresAt ? (
            <CountdownBanner expiresAt={detail.holdExpiresAt} label="Hold expires in" />
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {actionError}
            </div>
          ) : null}

          {checkout?.mode === 'redirect' ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm">
              <p className="font-semibold text-indigo-950">Checkout session ready</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <a
                  href={checkout.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Continue to Stripe Checkout
                </a>
                <Link
                  to={`/bookings/${booking.id}/checkout-return`}
                  className="inline-flex items-center rounded-xl border border-indigo-300 bg-white px-4 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100"
                >
                  Check Return Status
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleRetry()}
                disabled={retryMutation.isPending}
                className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {retryMutation.isPending
                  ? 'Refreshing Checkout...'
                  : 'Retry Payment / Get Checkout Details'}
              </button>
              <Link
                to={`/bookings/${booking.id}/checkout-return`}
                className="inline-flex items-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Open Checkout Status
              </Link>
            </div>
          )}

          {checkout?.mode === 'manual_transfer' ? (
            <dl className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <dt className="text-slate-500">Bank</dt>
                <dd className="font-semibold text-slate-900">
                  {checkout.bankInstructions.bankName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Reference</dt>
                <dd className="font-mono font-bold text-indigo-700">
                  {checkout.bankInstructions.reference}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Account</dt>
                <dd className="font-mono text-slate-900">
                  {checkout.bankInstructions.accountNumber}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Routing</dt>
                <dd className="font-mono text-slate-900">
                  {checkout.bankInstructions.routingNumber}
                </dd>
              </div>
            </dl>
          ) : null}

          {isManualMode ? (
            <form
              onSubmit={handleManualProofSubmit}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <p className="text-sm font-semibold text-slate-900">
                Upload Manual Transfer Proof
              </p>
              <div>
                <label
                  htmlFor="dash-manual-ref"
                  className="block text-xs font-medium text-slate-700"
                >
                  Bank Reference
                </label>
                <input
                  id="dash-manual-ref"
                  type="text"
                  required
                  minLength={3}
                  value={manualBankRef}
                  onChange={(e) => setManualBankRef(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="dash-manual-file"
                  className="block text-xs font-medium text-slate-700"
                >
                  Receipt (PNG/JPEG/WebP/PDF)
                </label>
                <input
                  id="dash-manual-file"
                  type="file"
                  required
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  className="mt-1 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={manualProofMutation.isPending}
                className="inline-flex items-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {manualProofMutation.isPending ? 'Uploading...' : 'Submit Proof'}
              </button>
            </form>
          ) : null}
        </div>
      )}
    </ModalShell>
  );
}
