import { formatMinorUsd } from '@handylink/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { CountdownBanner, StatusBadge } from '../../components/States';
import {
  useRetryPaymentMutation,
  useSubmitManualProofMutation,
  type BookingRecordDto,
  type CheckoutResultDto,
} from './api';

const ACCEPTED_PROOF_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function isHoldExpiredTimestamp(holdExpiresAt: string | null | undefined): boolean {
  if (!holdExpiresAt) return false;
  const ms = Date.parse(holdExpiresAt);
  return Number.isFinite(ms) && ms <= Date.now();
}

export interface ExpiredHoldBannerProps {
  onPickNewSlot?: () => void;
  rebookTo?: string;
}

export function ExpiredHoldBanner({ onPickNewSlot, rebookTo }: ExpiredHoldBannerProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-950 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
            Expired Hold
          </span>
          <h3 className="mt-2 text-base font-bold text-rose-950">
            Your 10-minute slot hold has expired
          </h3>
        </div>
        <span className="rounded-lg border border-rose-200 bg-white px-3 py-1 font-mono text-base font-bold text-rose-700 tabular-nums">
          00:00
        </span>
      </div>
      <p className="mt-2 text-sm text-rose-800">
        The temporary slot hold was released so other customers can book it. Please pick a new
        available time slot to try again.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {onPickNewSlot ? (
          <button
            type="button"
            onClick={onPickNewSlot}
            className="inline-flex items-center rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-800"
          >
            Pick a New Slot
          </button>
        ) : rebookTo ? (
          <Link
            to={rebookTo}
            className="inline-flex items-center rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-800"
          >
            Pick a New Slot
          </Link>
        ) : null}
        <Link
          to="/customer"
          className="inline-flex items-center rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-800 transition hover:bg-rose-100"
        >
          View My Bookings
        </Link>
      </div>
    </div>
  );
}

export interface PendingReviewCardProps {
  booking: BookingRecordDto;
  showCheckoutReturnLink?: boolean;
}

export function PendingReviewCard({
  booking,
  showCheckoutReturnLink = true,
}: PendingReviewCardProps) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-amber-950 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <StatusBadge status="payment_pending_review" label="Payment Pending Review" />
          <span className="font-mono text-xs font-semibold text-amber-900">
            {booking.bookingCode}
          </span>
        </div>
        <span className="text-sm font-bold text-amber-950">
          {formatMinorUsd(booking.priceMinor)}
        </span>
      </div>
      <h3 className="mt-3 text-lg font-bold text-amber-950">
        Bank Transfer Proof Submitted
      </h3>
      <p className="mt-1.5 text-sm text-amber-900">
        Thank you! Your transfer proof has been uploaded and your slot remains reserved while an
        administrator verifies your bank transfer.
      </p>
      {booking.manualBankRef ? (
        <p className="mt-2 text-xs font-medium text-amber-900">
          Bank reference submitted:{' '}
          <span className="rounded bg-white px-2 py-0.5 font-mono font-semibold">
            {booking.manualBankRef}
          </span>
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          to="/customer"
          className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          Go to My Bookings
        </Link>
        {showCheckoutReturnLink ? (
          <Link
            to={`/bookings/${booking.id}/checkout-return`}
            className="inline-flex items-center rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-900 transition hover:bg-amber-100"
          >
            View Status Page
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export interface HeldCheckoutSectionProps {
  booking: BookingRecordDto;
  checkout: CheckoutResultDto;
  onBookingUpdated: (nextBooking: BookingRecordDto, nextCheckout?: CheckoutResultDto) => void;
  onPickNewSlot?: () => void;
  rebookTo?: string;
}

export function HeldCheckoutSection({
  booking,
  checkout,
  onBookingUpdated,
  onPickNewSlot,
  rebookTo,
}: HeldCheckoutSectionProps) {
  const [holdExpired, setHoldExpired] = useState<boolean>(() =>
    booking.status === 'expired' || isHoldExpiredTimestamp(booking.holdExpiresAt),
  );
  const [manualBankRef, setManualBankRef] = useState(booking.bookingCode);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);

  const retryMutation = useRetryPaymentMutation();
  const manualProofMutation = useSubmitManualProofMutation();

  useEffect(() => {
    setHoldExpired(booking.status === 'expired' || isHoldExpiredTimestamp(booking.holdExpiresAt));
  }, [booking.status, booking.holdExpiresAt]);

  const handleExpire = useCallback(() => {
    setHoldExpired(true);
  }, []);

  if (booking.status === 'payment_pending_review') {
    return <PendingReviewCard booking={booking} />;
  }

  if (booking.status === 'expired' || holdExpired) {
    return (
      <ExpiredHoldBanner
        onPickNewSlot={onPickNewSlot}
        rebookTo={rebookTo ?? `/services/${booking.serviceId}/book`}
      />
    );
  }

  const handleRetryPayment = async () => {
    setActionError(null);
    setRetryNotice(null);
    try {
      const result = await retryMutation.mutateAsync(booking.id);
      onBookingUpdated(result.booking, result.checkout);
      setRetryNotice('A fresh checkout session has been created. You can complete payment now.');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to create a fresh payment session right now.');
      }
    }
  };

  const handleManualProofSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const trimmedRef = manualBankRef.trim();
    if (trimmedRef.length < 3 || trimmedRef.length > 120) {
      setActionError('Bank reference must be between 3 and 120 characters.');
      return;
    }
    if (!proofFile) {
      setActionError('Please attach a receipt image (PNG, JPEG, WebP) or PDF.');
      return;
    }
    if (proofFile.type && !ACCEPTED_PROOF_TYPES.has(proofFile.type)) {
      setActionError('Only PNG, JPEG, WebP, or PDF proof files are accepted.');
      return;
    }
    const maxBytes = proofFile.type === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
    if (proofFile.size > maxBytes) {
      setActionError(
        proofFile.type === 'application/pdf'
          ? 'PDF file must be 10 MB or smaller.'
          : 'Image file must be 5 MB or smaller.',
      );
      return;
    }

    try {
      const res = await manualProofMutation.mutateAsync({
        bookingId: booking.id,
        manualBankRef: trimmedRef,
        file: proofFile,
      });
      onBookingUpdated(res.booking);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Failed to upload payment proof. Please try again.');
      }
    }
  };

  return (
    <div className="space-y-5">
      {booking.holdExpiresAt ? (
        <CountdownBanner
          expiresAt={booking.holdExpiresAt}
          onExpire={handleExpire}
          label="Slot hold expires in"
          expiredMessage="This slot hold has expired (00:00). Please choose another available time slot."
        />
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      ) : null}

      {retryNotice ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {retryNotice}
        </div>
      ) : null}

      {checkout.mode === 'redirect' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
                Stripe Escrow Checkout
              </span>
              <h3 className="mt-1 text-lg font-bold text-slate-900">
                Complete Payment ({formatMinorUsd(booking.priceMinor)})
              </h3>
            </div>
            <StatusBadge status={booking.status} />
          </div>
          <p className="mt-2 text-sm text-slate-600">
            Booking <span className="font-mono font-semibold text-slate-800">{booking.bookingCode}</span>{' '}
            is held for you. Continue to Stripe to authorize your upfront escrow payment.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <a
              href={checkout.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Continue to Stripe Checkout
            </a>
            <Link
              to={`/bookings/${booking.id}/checkout-return`}
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Check Payment Status
            </Link>
            <button
              type="button"
              onClick={() => void handleRetryPayment()}
              disabled={retryMutation.isPending}
              className="inline-flex items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
            >
              {retryMutation.isPending ? 'Refreshing...' : 'Retry Payment'}
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Card declined or session closed? Click <strong>Retry Payment</strong> while your hold is
            active to generate a new checkout link.
          </p>
        </div>
      ) : (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
                Manual Bank Transfer
              </span>
              <h3 className="mt-1 text-lg font-bold text-slate-900">
                Transfer Instructions &amp; Proof Upload
              </h3>
            </div>
            <StatusBadge status={booking.status} />
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Bank Name</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {checkout.bankInstructions.bankName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Account Name</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {checkout.bankInstructions.accountName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Account Number</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                {checkout.bankInstructions.accountNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Routing Number</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                {checkout.bankInstructions.routingNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Payment Reference</dt>
              <dd className="mt-0.5 font-mono font-bold text-indigo-700">
                {checkout.bankInstructions.reference}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Exact Amount Due</dt>
              <dd className="mt-0.5 font-bold text-slate-900">
                {formatMinorUsd(checkout.bankInstructions.amountMinor)}{' '}
                <span className="text-xs font-medium text-slate-500">
                  ({checkout.bankInstructions.currency})
                </span>
              </dd>
            </div>
          </dl>

          <form onSubmit={handleManualProofSubmit} className="space-y-4 border-t border-slate-100 pt-4">
            <div>
              <label
                htmlFor="manual-bank-ref"
                className="block text-sm font-medium text-slate-700"
              >
                Bank Transfer Reference Number
              </label>
              <input
                id="manual-bank-ref"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={manualBankRef}
                onChange={(e) => setManualBankRef(e.target.value)}
                placeholder="e.g. TXN-20261211-8842"
                className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="manual-proof-file"
                className="block text-sm font-medium text-slate-700"
              >
                Upload Transfer Receipt (PNG, JPEG, WebP up to 5 MB or PDF up to 10 MB)
              </label>
              <input
                id="manual-proof-file"
                type="file"
                required
                accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={manualProofMutation.isPending}
                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {manualProofMutation.isPending ? 'Uploading Proof...' : 'Submit Transfer Proof'}
              </button>
              <Link
                to={`/bookings/${booking.id}/checkout-return`}
                className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Check Status Page
              </Link>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
