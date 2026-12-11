import { formatMinorUsd } from '@handylink/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { IconArrowRight, IconCheck } from '../../components/BrandSvg';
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
      eyebrow="Complete reservation"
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
              className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {actionError}
            </div>
          ) : null}

          {checkout?.mode === 'redirect' ? (
            <div className="rounded-xl border border-pine-mist bg-pine-soft/50 p-4 text-sm">
              <p className="font-bold text-ink">Checkout session ready</p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <a
                  href={checkout.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hl-btn-primary"
                >
                  Continue to Stripe Checkout <IconArrowRight className="h-4 w-4" />
                </a>
                <Link
                  to={`/bookings/${booking.id}/checkout-return`}
                  className="hl-btn-secondary"
                >
                  Check Return Status
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleRetry()}
                disabled={retryMutation.isPending}
                className="hl-btn-primary"
              >
                {retryMutation.isPending
                  ? 'Refreshing Checkout...'
                  : 'Retry Payment / Get Checkout Details'}
              </button>
              <Link
                to={`/bookings/${booking.id}/checkout-return`}
                className="hl-btn-secondary"
              >
                Open Checkout Status
              </Link>
            </div>
          )}

          {checkout?.mode === 'manual_transfer' ? (
            <div className="overflow-hidden rounded-xl border border-line bg-linen/70">
              <div className="flex items-center justify-between border-b border-line px-4 py-2">
                <span className="hl-eyebrow text-[10px] text-ink-muted">Escrow wire ledger</span>
                <span className="hl-num text-[10px] font-semibold text-copper">
                  {booking.bookingCode}
                </span>
              </div>
              <dl className="grid grid-cols-2 bg-surface text-xs">
                <div className="border-r border-b border-line px-3.5 py-2.5">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Bank</dt>
                  <dd className="mt-0.5 font-bold text-ink">
                    {checkout.bankInstructions.bankName}
                  </dd>
                </div>
                <div className="border-b border-line bg-copper-soft/50 px-3.5 py-2.5">
                  <dt className="hl-eyebrow text-[9px] text-copper">Reference</dt>
                  <dd className="hl-num mt-0.5 font-extrabold break-all text-copper">
                    {checkout.bankInstructions.reference}
                  </dd>
                </div>
                <div className="border-r border-line px-3.5 py-2.5">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Account</dt>
                  <dd className="hl-num mt-0.5 font-semibold text-ink">
                    {checkout.bankInstructions.accountNumber}
                  </dd>
                </div>
                <div className="px-3.5 py-2.5">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Routing</dt>
                  <dd className="hl-num mt-0.5 font-semibold text-ink">
                    {checkout.bankInstructions.routingNumber}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}

          {isManualMode ? (
            <form
              onSubmit={handleManualProofSubmit}
              className="space-y-3 border-t border-line pt-4"
            >
              <p className="text-sm font-bold text-ink">
                Upload Manual Transfer Proof
              </p>
              <div>
                <label
                  htmlFor="dash-manual-ref"
                  className="mb-1.5 block text-xs font-bold text-ink-secondary"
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
                  className="hl-input hl-num"
                />
              </div>
              <div>
                <label
                  htmlFor="dash-manual-file"
                  className="mb-1.5 block text-xs font-bold text-ink-secondary"
                >
                  Receipt (PNG/JPEG/WebP/PDF)
                </label>
                <div className="relative rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-4 text-center transition hover:border-pine hover:bg-pine-soft/30">
                  <input
                    id="dash-manual-file"
                    type="file"
                    required
                    accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <p className="pointer-events-none text-xs font-bold text-ink">
                    {proofFile ? proofFile.name : 'Drop your transfer receipt here, or browse'}
                  </p>
                  <p className="pointer-events-none mt-1 text-[11px] text-ink-muted">
                    PNG, JPEG, WebP ≤ 5 MB · PDF ≤ 10 MB
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={manualProofMutation.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-trust px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-trust/90 disabled:opacity-55"
              >
                <IconCheck className="h-4 w-4" />
                {manualProofMutation.isPending ? 'Uploading...' : 'Submit Proof'}
              </button>
            </form>
          ) : null}
        </div>
      )}
    </ModalShell>
  );
}
