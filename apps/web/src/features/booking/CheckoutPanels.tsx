import { formatMinorUsd } from '@handylink/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconLock,
} from '../../components/BrandSvg';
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
    <div role="alert" className="overflow-hidden rounded-2xl border border-danger-line bg-danger-soft shadow-card">
      <div className="flex items-start gap-4 p-5 sm:p-6">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-danger-line bg-surface text-danger">
          <IconClock className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="hl-eyebrow text-danger">Reservation released</p>
              <h3 className="mt-1 text-lg font-bold text-ink">Your 10-minute slot hold has expired</h3>
            </div>
            <span className="hl-num rounded-lg border border-danger-line bg-surface px-3 py-1.5 text-base font-bold text-danger">
              00:00
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-ink-secondary">
            The temporary hold was released so other customers can book this time. Choose a new available slot to try again.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5 border-t border-danger-line bg-surface/60 px-5 py-4 sm:px-6">
        {onPickNewSlot ? (
          <button type="button" onClick={onPickNewSlot} className="hl-btn-primary">
            Pick a New Slot <IconArrowRight />
          </button>
        ) : rebookTo ? (
          <Link to={rebookTo} className="hl-btn-primary">
            Pick a New Slot <IconArrowRight />
          </Link>
        ) : null}
        <Link to="/customer" className="hl-btn-secondary">View My Bookings</Link>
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
    <div className="hl-card overflow-hidden border-amber-line">
      <div className="bg-amber-soft p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-line bg-surface text-amber-warm">
            <IconClock className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge status="payment_pending_review" label="Payment Pending Review" />
              <span className="hl-num text-base font-bold text-ink">{formatMinorUsd(booking.priceMinor)}</span>
            </div>
            <h3 className="mt-3 text-lg font-bold text-ink">Bank transfer proof submitted</h3>
            <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
              Your receipt is with our verification team. Your slot remains reserved while an administrator verifies the transfer.
            </p>
          </div>
        </div>
      </div>
      <div className="px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-ink-muted">Booking <strong className="hl-num text-ink">{booking.bookingCode}</strong></span>
          {booking.manualBankRef ? (
            <span className="text-ink-muted">Bank reference <strong className="hl-num ml-1 rounded-md bg-linen px-2 py-1 text-ink">{booking.manualBankRef}</strong></span>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link to="/customer" className="hl-btn-primary">Go to My Bookings <IconArrowRight /></Link>
          {showCheckoutReturnLink ? (
            <Link to={`/bookings/${booking.id}/checkout-return`} className="hl-btn-secondary">View Status Page</Link>
          ) : null}
        </div>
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
  showCountdown?: boolean;
  externalHoldExpired?: boolean;
}

export function HeldCheckoutSection({
  booking,
  checkout,
  onBookingUpdated,
  onPickNewSlot,
  rebookTo,
  showCountdown = true,
  externalHoldExpired = false,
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

  useEffect(() => {
    if (externalHoldExpired) setHoldExpired(true);
  }, [externalHoldExpired]);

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
    <div className="space-y-4">
      {showCountdown && booking.holdExpiresAt ? (
        <CountdownBanner
          expiresAt={booking.holdExpiresAt}
          onExpire={handleExpire}
          label="Slot hold expires in"
          expiredMessage="This slot hold has expired (00:00). Please choose another available time slot."
        />
      ) : null}

      {actionError ? (
        <div role="alert" className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {actionError}
        </div>
      ) : null}

      {retryNotice ? (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-trust-line bg-trust-soft px-4 py-3 text-sm text-trust">
          <IconCheck className="mt-0.5 h-4 w-4 shrink-0" /> {retryNotice}
        </div>
      ) : null}

      {checkout.mode === 'redirect' ? (
        <section className="hl-card overflow-hidden">
          <div className="border-b border-line bg-linen/50 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="hl-eyebrow text-copper">Secure card checkout</p>
                <h3 className="mt-1.5 text-xl font-bold text-ink">Complete your escrow payment</h3>
                <p className="mt-1 text-sm text-ink-secondary">Booking <span className="hl-num font-bold text-ink">{booking.bookingCode}</span> is held for you.</p>
              </div>
              <StatusBadge status={booking.status} />
            </div>
          </div>
          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-3.5">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-pine-soft text-pine"><IconLock className="h-4 w-4" /></span>
                <div>
                  <p className="text-xs font-bold text-ink">Stripe escrow checkout</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">Encrypted, secure card authorization</p>
                </div>
              </div>
              <span className="hl-num text-lg font-bold text-ink">{formatMinorUsd(booking.priceMinor)}</span>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <a href={checkout.checkoutUrl} target="_blank" rel="noopener noreferrer" className="hl-btn-primary">
                Continue to Stripe Checkout <IconArrowRight />
              </a>
              <Link to={`/bookings/${booking.id}/checkout-return`} className="hl-btn-secondary">Check Payment Status</Link>
              <button type="button" onClick={() => void handleRetryPayment()} disabled={retryMutation.isPending} className="hl-btn-secondary">
                {retryMutation.isPending ? 'Refreshing...' : 'Retry Payment'}
              </button>
            </div>
            <p className="mt-4 text-xs leading-5 text-ink-muted">
              Card declined or session closed? Use <strong className="font-semibold text-ink-secondary">Retry Payment</strong> while your hold is active to generate a fresh checkout link.
            </p>
          </div>
        </section>
      ) : (
        <section className="hl-card overflow-hidden">
          <div className="flex items-start justify-between gap-4 border-b border-line bg-linen/50 p-5 sm:p-6">
            <div>
              <p className="hl-eyebrow text-copper">Manual bank transfer</p>
              <h3 className="mt-1.5 text-xl font-bold text-ink">Wire instructions & proof</h3>
              <p className="mt-1 text-sm text-ink-secondary">Transfer the exact amount, then attach your bank receipt.</p>
            </div>
            <StatusBadge status={booking.status} />
          </div>

          <div className="p-5 sm:p-6">
            <div className="overflow-hidden rounded-xl border border-line bg-linen/70">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <span className="hl-eyebrow text-ink-muted">Escrow wire ledger</span>
                <span className="hl-num text-[10px] font-semibold tracking-wider text-copper">HL / {booking.bookingCode}</span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2">
                <div className="border-b border-line px-4 py-3 sm:border-r">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Bank name</dt>
                  <dd className="mt-1 text-sm font-bold text-ink">{checkout.bankInstructions.bankName}</dd>
                </div>
                <div className="border-b border-line px-4 py-3">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Account name</dt>
                  <dd className="mt-1 text-sm font-bold text-ink">{checkout.bankInstructions.accountName}</dd>
                </div>
                <div className="border-b border-line px-4 py-3 sm:border-r">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Account number</dt>
                  <dd className="hl-num mt-1 text-sm font-bold tracking-wide text-ink">{checkout.bankInstructions.accountNumber}</dd>
                </div>
                <div className="border-b border-line px-4 py-3">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Routing number</dt>
                  <dd className="hl-num mt-1 text-sm font-bold tracking-wide text-ink">{checkout.bankInstructions.routingNumber}</dd>
                </div>
                <div className="border-b border-line bg-copper-soft/50 px-4 py-3 sm:border-r sm:border-b-0">
                  <dt className="hl-eyebrow text-[9px] text-copper">Payment reference</dt>
                  <dd className="hl-num mt-1 text-sm font-extrabold break-all text-copper">{checkout.bankInstructions.reference}</dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Exact amount due</dt>
                  <dd className="hl-num mt-1 text-base font-extrabold text-ink">
                    {formatMinorUsd(checkout.bankInstructions.amountMinor)} <span className="text-[10px] font-medium text-ink-muted">{checkout.bankInstructions.currency}</span>
                  </dd>
                </div>
              </dl>
            </div>
            <p className="mt-2.5 text-[11px] leading-5 text-ink-muted">Copy each value exactly as shown. The payment reference reconciles your transfer to this booking.</p>

            <form onSubmit={handleManualProofSubmit} className="mt-5 space-y-4 border-t border-line pt-5">
              <div>
                <label htmlFor="manual-bank-ref" className="mb-1.5 block text-xs font-bold text-ink-secondary">Bank transfer reference number</label>
                <input
                  id="manual-bank-ref"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={manualBankRef}
                  onChange={(e) => setManualBankRef(e.target.value)}
                  placeholder="e.g. TXN-20261211-8842"
                  className="hl-input hl-num"
                />
              </div>

              <div>
                <label htmlFor="manual-proof-file" className="mb-1.5 block text-xs font-bold text-ink-secondary">Transfer receipt</label>
                <div className="relative rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-5 text-center transition hover:border-pine hover:bg-pine-soft/30">
                  <input
                    id="manual-proof-file"
                    type="file"
                    required
                    accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <span className="pointer-events-none mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-pine shadow-card">
                    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 11.5v3A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5v-3" />
                    </svg>
                  </span>
                  <p className="pointer-events-none mt-2 text-xs font-bold text-ink">{proofFile ? proofFile.name : 'Drop your receipt here, or browse files'}</p>
                  <p className="pointer-events-none mt-1 text-[11px] text-ink-muted">PNG, JPEG, WebP ≤ 5 MB · PDF ≤ 10 MB</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button type="submit" disabled={manualProofMutation.isPending} className="hl-btn-primary">
                  {manualProofMutation.isPending ? 'Uploading Proof...' : 'Submit Transfer Proof'} <IconArrowRight />
                </button>
                <Link to={`/bookings/${booking.id}/checkout-return`} className="hl-btn-secondary">Check Status Page</Link>
              </div>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
