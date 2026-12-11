import { formatMinorUsd } from '@handylink/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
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
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  if (bookingQuery.isError || !booking) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <ErrorState
          title="Could not load booking checkout status"
          message={bookingQuery.error?.message ?? 'Booking could not be found.'}
          onRetry={() => void bookingQuery.refetch()}
        />
        <div className="mt-6">
          <Link to="/customer" className="text-sm font-semibold text-indigo-600 hover:underline">
            ← Back to Customer Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const rebookPath = `/services/${booking.serviceId}/book`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Checkout Status
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Booking <span className="font-mono font-semibold">{booking.bookingCode}</span>
          </p>
        </div>
        <StatusBadge status={booking.status} />
      </div>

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
          <div className="space-y-5">
            {booking.holdExpiresAt ? (
              <CountdownBanner
                expiresAt={booking.holdExpiresAt}
                onExpire={handleLocalExpire}
                label="Slot hold expires in"
              />
            ) : null}

            <div className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="mt-1 h-5 w-5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Waiting for payment confirmation...
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    We are automatically checking your booking status every 2 seconds. If your
                    payment just completed, this page will update shortly.
                  </p>
                </div>
              </div>

              {retryError ? (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {retryError}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void handleRetryPayment()}
                  disabled={retryMutation.isPending}
                  className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {retryMutation.isPending ? 'Preparing Checkout...' : 'Retry Payment'}
                </button>
                <button
                  type="button"
                  onClick={() => void bookingQuery.refetch()}
                  className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Refresh Now
                </button>
                <Link
                  to="/customer"
                  className="inline-flex items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Go to My Bookings
                </Link>
              </div>
            </div>
          </div>
        )
      ) : null}

      {booking.status === 'confirmed' ||
      booking.status === 'in_progress' ||
      booking.status === 'completed' ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-emerald-950 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-emerald-950">Booking Confirmed!</h2>
            <span className="text-lg font-bold text-emerald-900">
              {formatMinorUsd(booking.priceMinor)}
            </span>
          </div>
          <p className="mt-2 text-sm text-emerald-900">
            Your payment has been secured in HandyLink escrow and your appointment is scheduled.
          </p>
          <dl className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Booking Code</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                {booking.bookingCode}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Total Held in Escrow</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {formatMinorUsd(booking.priceMinor)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Your Local Time</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatDateTimeLong(booking.startsAt, booking.customerTimezone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Provider Local Time</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatDateTimeLong(booking.startsAt, booking.providerTimezone)}
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/customer"
              className="inline-flex items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              View in Customer Dashboard →
            </Link>
          </div>
        </div>
      ) : null}

      {booking.status === 'payment_pending_review' ? (
        <PendingReviewCard booking={booking} showCheckoutReturnLink={false} />
      ) : null}

      {booking.status === 'expired' ? <ExpiredHoldBanner rebookTo={rebookPath} /> : null}

      {booking.status === 'orphaned_payment' ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-950 shadow-xs"
        >
          <h2 className="text-lg font-bold text-rose-950">
            Hold Expired Before Payment Settled — Automatic Refund Issued
          </h2>
          <p className="mt-2 text-sm text-rose-900">
            Your 10-minute slot hold expired before payment confirmation arrived, so the slot was
            released and a full automatic refund of {formatMinorUsd(booking.priceMinor)} has been
            initiated.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={rebookPath}
              className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Book Another Slot
            </Link>
            <Link
              to="/customer"
              className="inline-flex items-center rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-900 transition hover:bg-rose-100"
            >
              Go to Customer Dashboard
            </Link>
          </div>
        </div>
      ) : null}

      {booking.status === 'canceled_by_customer' || booking.status === 'canceled_by_provider' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">
            {booking.status === 'canceled_by_customer'
              ? 'Booking Canceled by Customer'
              : 'Booking Canceled by Provider'}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {booking.status === 'canceled_by_customer'
              ? 'This booking has been canceled. Any eligible refund under the cancellation policy is processed automatically.'
              : 'The provider canceled this booking. A 100% refund has been issued to your payment method.'}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={rebookPath}
              className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Book a New Time
            </Link>
            <Link
              to="/customer"
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Go to Customer Dashboard
            </Link>
          </div>
        </div>
      ) : null}

      {booking.status === 'disputed' ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">Booking Under Dispute</h2>
          <p className="mt-2 text-sm text-slate-600">
            Escrow funds remain safely frozen while our team reviews the dispute.
          </p>
          <div className="mt-5">
            <Link
              to="/customer"
              className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Manage in Customer Dashboard →
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
