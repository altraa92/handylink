import { formatMinorUsd } from '@handylink/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import {
  EscrowShieldSvg,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconLock,
} from '../../components/BrandSvg';
import {
  CountdownBanner,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from '../../components/States';
import {
  formatDateTimeLong,
  useBookingStatus,
  useRetryPaymentMutation,
  type BookingRecordDto,
  type CheckoutResultDto,
} from './api';
import {
  ExpiredHoldBanner,
  HeldCheckoutSection,
  isHoldExpiredTimestamp,
  PendingReviewCard,
} from './CheckoutPanels';

export function CheckoutReturnPage() {
  const { id: bookingId } = useParams<{ id: string }>();

  const bookingQuery = useBookingStatus(bookingId, true);
  const retryMutation = useRetryPaymentMutation();

  const [retryCheckout, setRetryCheckout] = useState<CheckoutResultDto | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [holdExpiredLocally, setHoldExpiredLocally] = useState(false);

  const booking = bookingQuery.data?.booking;

  useEffect(() => {
    if (booking) {
      setHoldExpiredLocally(
        booking.status === 'expired' || isHoldExpiredTimestamp(booking.holdExpiresAt),
      );
    }
  }, [booking]);

  const handleLocalExpire = useCallback(() => {
    setHoldExpiredLocally(true);
  }, []);

  const handleRetryPayment = async () => {
    if (!booking) return;
    setRetryError(null);
    try {
      const result = await retryMutation.mutateAsync(booking.id);
      setRetryCheckout(result.checkout);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setRetryError(err.message);
      } else {
        setRetryError('Unable to restart checkout right now.');
      }
    }
  };

  const handleBookingUpdated = (
    _nextBooking: BookingRecordDto,
    nextCheckout?: CheckoutResultDto,
  ) => {
    if (nextCheckout) {
      setRetryCheckout(nextCheckout);
    }
    void bookingQuery.refetch();
  };

  if (bookingQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  if (bookingQuery.isError || !booking) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <ErrorState
          title="Could not load booking checkout status"
          message={bookingQuery.error?.message ?? 'Booking could not be found.'}
          onRetry={() => void bookingQuery.refetch()}
        />
        <Link to="/customer" className="hl-btn-secondary mt-5">
          <IconArrowLeft className="h-4 w-4" /> Back to Customer Dashboard
        </Link>
      </div>
    );
  }

  const rebookPath = `/services/${booking.serviceId}/book`;

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-ink-muted">
        <Link to="/customer" className="inline-flex items-center gap-1.5 font-semibold hover:text-pine">
          <IconArrowLeft className="h-3.5 w-3.5" /> My Bookings
        </Link>
        <span aria-hidden="true">/</span>
        <span className="hl-num font-semibold text-ink-secondary">{booking.bookingCode}</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="hl-eyebrow text-copper">Escrow checkout status</p>
          <h1 className="mt-1 text-[26px] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-[32px]">
            Booking <span className="hl-num font-bold">{booking.bookingCode}</span>
          </h1>
        </div>
        <StatusBadge status={booking.status} />
      </header>

      {booking.status === 'held' ? (
        holdExpiredLocally ? (
          <ExpiredHoldBanner rebookTo={rebookPath} />
        ) : retryCheckout ? (
          <HeldCheckoutSection
            booking={booking}
            checkout={retryCheckout}
            onBookingUpdated={handleBookingUpdated}
            rebookTo={rebookPath}
          />
        ) : (
          <div className="space-y-4">
            {booking.holdExpiresAt ? (
              <CountdownBanner
                expiresAt={booking.holdExpiresAt}
                onExpire={handleLocalExpire}
                label="Slot hold expires in"
              />
            ) : null}

            <section className="hl-card overflow-hidden">
              <div className="border-b border-line bg-linen/50 p-5 sm:p-6">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-pine-mist bg-pine-soft text-pine">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-pine border-t-transparent" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="hl-eyebrow text-copper">Live verification</p>
                    <h2 className="mt-1 text-lg font-bold text-ink">
                      Waiting for payment confirmation...
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-ink-secondary">
                      We automatically check your booking status every{' '}
                      <span className="hl-num font-semibold text-ink">2s</span>. If your payment just
                      completed, this page updates as soon as settlement lands.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                {retryError ? (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
                  >
                    {retryError}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleRetryPayment()}
                    disabled={retryMutation.isPending}
                    className="hl-btn-primary"
                  >
                    {retryMutation.isPending ? 'Preparing Checkout...' : 'Retry Payment'}
                    {!retryMutation.isPending ? <IconArrowRight className="h-4 w-4" /> : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => void bookingQuery.refetch()}
                    className="hl-btn-secondary"
                  >
                    Refresh Now
                  </button>
                  <Link to="/customer" className="hl-btn-secondary">
                    Go to My Bookings
                  </Link>
                </div>
              </div>
            </section>
          </div>
        )
      ) : null}

      {booking.status === 'confirmed' ||
      booking.status === 'in_progress' ||
      booking.status === 'completed' ? (
        <section className="hl-card overflow-hidden border-trust-line">
          <div className="hl-blueprint-dark relative p-5 text-white sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-trust text-white shadow-card">
                  <IconCheck className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="hl-eyebrow text-[#7de0b7]">Escrow secured</p>
                  <h2 className="mt-1 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                    Booking <span className="font-serif font-normal italic">confirmed</span>
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-white/70 sm:text-sm">
                    Your payment is locked in HandyLink escrow and releases only when you confirm the
                    finished job.
                  </p>
                </div>
              </div>
              <EscrowShieldSvg className="hidden h-14 w-12 shrink-0 sm:block" />
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="overflow-hidden rounded-xl border border-line bg-linen/60">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <span className="hl-eyebrow text-ink-muted">Confirmed escrow receipt</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-trust">
                  <IconLock className="h-3.5 w-3.5" /> Funds protected
                </span>
              </div>
              <dl className="grid grid-cols-1 bg-surface sm:grid-cols-2">
                <div className="border-b border-line px-4 py-3 sm:border-r">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Booking code</dt>
                  <dd className="hl-num mt-1 text-sm font-bold text-ink">{booking.bookingCode}</dd>
                </div>
                <div className="border-b border-line px-4 py-3">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Total held in escrow</dt>
                  <dd className="hl-num mt-1 text-base font-extrabold text-trust">
                    {formatMinorUsd(booking.priceMinor)}{' '}
                    <span className="text-[10px] font-medium text-ink-muted">{booking.currency}</span>
                  </dd>
                </div>
                <div className="border-b border-line px-4 py-3 sm:border-r sm:border-b-0">
                  <dt className="hl-eyebrow flex items-center gap-1 text-[9px] text-ink-muted">
                    <IconClock className="h-3 w-3" /> Your local time
                  </dt>
                  <dd className="mt-1 text-xs leading-5 font-semibold text-ink-secondary">
                    {formatDateTimeLong(booking.startsAt, booking.customerTimezone)}
                  </dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="hl-eyebrow text-[9px] text-ink-muted">Provider local time</dt>
                  <dd className="mt-1 text-xs leading-5 text-ink-muted">
                    {formatDateTimeLong(booking.startsAt, booking.providerTimezone)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link to="/customer" className="hl-btn-primary">
                View in Customer Dashboard <IconArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/" className="hl-btn-secondary">
                Browse Services
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {booking.status === 'payment_pending_review' ? (
        <PendingReviewCard booking={booking} showCheckoutReturnLink={false} />
      ) : null}

      {booking.status === 'expired' ? <ExpiredHoldBanner rebookTo={rebookPath} /> : null}

      {booking.status === 'orphaned_payment' ? (
        <section
          role="alert"
          className="hl-card overflow-hidden border-danger-line"
        >
          <div className="border-b border-danger-line bg-danger-soft p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-danger-line bg-surface text-danger">
                <IconClock className="h-5 w-5" />
              </span>
              <div>
                <p className="hl-eyebrow text-danger">Automatic refund initiated</p>
                <h2 className="mt-1 text-lg font-bold text-ink">
                  Hold expired before payment settled
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
                  Your 10-minute slot hold expired before payment confirmation arrived, so the slot was
                  released and a full automatic refund of{' '}
                  <strong className="hl-num text-ink">{formatMinorUsd(booking.priceMinor)}</strong> has
                  been initiated.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 px-5 py-4 sm:px-6">
            <Link to={rebookPath} className="hl-btn-primary">
              Book Another Slot <IconArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/customer" className="hl-btn-secondary">
              Go to Customer Dashboard
            </Link>
          </div>
        </section>
      ) : null}

      {booking.status === 'canceled_by_customer' || booking.status === 'canceled_by_provider' ? (
        <section className="hl-card overflow-hidden">
          <div className="border-b border-line bg-linen/60 p-5 sm:p-6">
            <p className="hl-eyebrow text-ink-muted">Booking closed</p>
            <h2 className="mt-1 text-lg font-bold text-ink">
              {booking.status === 'canceled_by_customer'
                ? 'Booking canceled by customer'
                : 'Booking canceled by provider'}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
              {booking.status === 'canceled_by_customer'
                ? 'This booking has been canceled. Any eligible refund under the cancellation policy is processed automatically.'
                : 'The provider canceled this booking. A 100% refund has been issued to your payment method.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 px-5 py-4 sm:px-6">
            <Link to={rebookPath} className="hl-btn-primary">
              Book a New Time <IconArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/customer" className="hl-btn-secondary">
              Go to Customer Dashboard
            </Link>
          </div>
        </section>
      ) : null}

      {booking.status === 'disputed' ? (
        <section className="hl-card overflow-hidden border-danger-line">
          <div className="border-b border-danger-line bg-danger-soft/60 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="hl-eyebrow text-danger">Escrow frozen</p>
                <h2 className="mt-1 text-lg font-bold text-ink">Booking under dispute</h2>
                <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
                  Escrow funds (<span className="hl-num font-semibold text-ink">{formatMinorUsd(booking.priceMinor)}</span>) remain
                  safely frozen while our team reviews the dispute and uploaded evidence.
                </p>
              </div>
              <EscrowShieldSvg className="hidden h-12 w-10 shrink-0 sm:block" />
            </div>
          </div>
          <div className="px-5 py-4 sm:px-6">
            <Link to="/customer" className="hl-btn-primary">
              Manage in Customer Dashboard <IconArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
