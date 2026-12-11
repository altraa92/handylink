import { formatMinorUsd, type BookingStatus } from '@handylink/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { ApiClientError } from '../../api/client';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  formatBookingDateTime,
  useConfirmCompletionMutation,
  useCustomerBookings,
  useEraseAccountMutation,
  useServiceSummary,
  type CustomerBookingListItemDto,
} from './api';
import { CancelModal } from './CancelModal';
import { DisputeModal } from './DisputeModal';
import { HeldPaymentModal } from './HeldPaymentModal';
import { RescheduleModal } from './RescheduleModal';
import { ReviewModal } from './ReviewModal';

type BookingTabKey = 'all' | 'upcoming' | 'past' | 'canceled_expired';

const UPCOMING_STATUSES = new Set<BookingStatus>([
  'held',
  'payment_pending_review',
  'confirmed',
  'in_progress',
]);
const PAST_STATUSES = new Set<BookingStatus>(['completed', 'disputed']);
const CANCELED_EXPIRED_STATUSES = new Set<BookingStatus>([
  'canceled_by_customer',
  'canceled_by_provider',
  'expired',
  'orphaned_payment',
]);

type ActiveModal =
  | { kind: 'reschedule'; booking: CustomerBookingListItemDto }
  | { kind: 'cancel'; booking: CustomerBookingListItemDto }
  | { kind: 'dispute'; booking: CustomerBookingListItemDto }
  | { kind: 'review'; booking: CustomerBookingListItemDto }
  | { kind: 'held_payment'; booking: CustomerBookingListItemDto }
  | null;

const DISPUTE_MAP_STORAGE_KEY = 'handylink:customer:disputeIds';

function readStoredDisputeIds(): Record<string, string> {
  try {
    const raw = window.sessionStorage.getItem(DISPUTE_MAP_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

interface BookingCardProps {
  booking: CustomerBookingListItemDto;
  isConfirmingCompletion: boolean;
  isReviewed: boolean;
  onConfirmCompletion: (booking: CustomerBookingListItemDto) => void;
  onOpenModal: (modal: ActiveModal) => void;
}

function BookingCard({
  booking,
  isConfirmingCompletion,
  isReviewed,
  onConfirmCompletion,
  onOpenModal,
}: BookingCardProps) {
  const serviceQuery = useServiceSummary(booking.serviceId);
  const service = serviceQuery.data?.service;

  const showProviderZone = booking.providerTimezone !== booking.customerTimezone;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge status={booking.status} />
            <span className="font-mono text-xs font-semibold text-slate-500">
              {booking.bookingCode}
            </span>
          </div>

          <h3 className="text-base font-bold text-slate-900">
            <Link to={`/services/${booking.serviceId}`} className="hover:text-indigo-600">
              {service?.title ?? `Service Booking (${booking.bookingCode})`}
            </Link>
          </h3>

          {service ? (
            <p className="text-xs text-slate-600">Provider: {service.provider.fullName}</p>
          ) : null}

          <div className="pt-1 text-sm text-slate-700">
            <p>
              <strong className="font-medium text-slate-900">Scheduled:</strong>{' '}
              {formatBookingDateTime(booking.startsAt, booking.customerTimezone)}
            </p>
            {showProviderZone ? (
              <p className="text-xs text-slate-500">
                Provider local time:{' '}
                {formatBookingDateTime(booking.startsAt, booking.providerTimezone)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col items-start gap-1 sm:items-end">
          <span className="text-lg font-bold text-slate-900">
            {formatMinorUsd(booking.priceMinor)}
          </span>
          <span className="text-xs text-slate-500">{booking.currency} Escrow</span>
        </div>
      </div>

      {/* Contextual Action Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        {booking.status === 'held' ? (
          <>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'held_payment', booking })}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Retry Payment / Upload Proof
            </button>
            <Link
              to={`/bookings/${booking.id}/checkout-return`}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Checkout Status
            </Link>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'cancel', booking })}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Cancel Hold
            </button>
          </>
        ) : null}

        {booking.status === 'payment_pending_review' ? (
          <>
            <Link
              to={`/bookings/${booking.id}/checkout-return`}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              View Transfer Status
            </Link>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'cancel', booking })}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Cancel Booking
            </button>
          </>
        ) : null}

        {booking.status === 'confirmed' || booking.status === 'in_progress' ? (
          <>
            <button
              type="button"
              disabled={isConfirmingCompletion}
              onClick={() => onConfirmCompletion(booking)}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {isConfirmingCompletion ? 'Confirming...' : 'Confirm Job Completed'}
            </button>
            {booking.status === 'confirmed' ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenModal({ kind: 'reschedule', booking })}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal({ kind: 'cancel', booking })}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  Cancel
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'dispute', booking })}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              Open Dispute
            </button>
          </>
        ) : null}

        {booking.status === 'completed' ? (
          <>
            <button
              type="button"
              disabled={isReviewed}
              onClick={() => onOpenModal({ kind: 'review', booking })}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-600"
            >
              {isReviewed ? 'Review Submitted' : 'Leave Verified Review'}
            </button>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'dispute', booking })}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              Open Dispute
            </button>
          </>
        ) : null}

        {booking.status === 'disputed' ? (
          <button
            type="button"
            onClick={() => onOpenModal({ kind: 'dispute', booking })}
            className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 transition hover:bg-rose-100"
          >
            Upload Dispute Evidence
          </button>
        ) : null}

        {CANCELED_EXPIRED_STATUSES.has(booking.status) ? (
          <Link
            to={`/services/${booking.serviceId}/book`}
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
          >
            Book Again
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export function CustomerDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const bookingsQuery = useCustomerBookings();
  const confirmCompletionMutation = useConfirmCompletionMutation();
  const eraseAccountMutation = useEraseAccountMutation();

  const [activeTab, setActiveTab] = useState<BookingTabKey>('all');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmingBookingId, setConfirmingBookingId] = useState<string | null>(null);
  const [disputeIdsByBooking, setDisputeIdsByBooking] = useState<Record<string, string>>(
    readStoredDisputeIds,
  );
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(() => new Set());

  const [showEraseConfirm, setShowEraseConfirm] = useState(false);
  const [eraseConfirmInput, setEraseConfirmInput] = useState('');
  const [eraseError, setEraseError] = useState<string | null>(null);

  const allBookings = bookingsQuery.data?.bookings ?? [];

  const counts = useMemo(() => {
    let upcoming = 0;
    let past = 0;
    let canceledExpired = 0;
    for (const b of allBookings) {
      if (UPCOMING_STATUSES.has(b.status)) upcoming += 1;
      else if (PAST_STATUSES.has(b.status)) past += 1;
      else if (CANCELED_EXPIRED_STATUSES.has(b.status)) canceledExpired += 1;
    }
    return {
      all: allBookings.length,
      upcoming,
      past,
      canceled_expired: canceledExpired,
    };
  }, [allBookings]);

  const filteredBookings = useMemo(() => {
    switch (activeTab) {
      case 'upcoming':
        return allBookings.filter((b) => UPCOMING_STATUSES.has(b.status));
      case 'past':
        return allBookings.filter((b) => PAST_STATUSES.has(b.status));
      case 'canceled_expired':
        return allBookings.filter((b) => CANCELED_EXPIRED_STATUSES.has(b.status));
      case 'all':
      default:
        return allBookings;
    }
  }, [allBookings, activeTab]);

  const handleConfirmCompletion = async (booking: CustomerBookingListItemDto) => {
    setBannerMessage(null);
    setBannerError(null);
    setConfirmingBookingId(booking.id);
    try {
      await confirmCompletionMutation.mutateAsync(booking.id);
      setBannerMessage(
        `Completion confirmed for booking ${booking.bookingCode}. Escrow funds have been released to the provider.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBannerError(err.message);
      } else {
        setBannerError('Unable to confirm completion right now.');
      }
    } finally {
      setConfirmingBookingId(null);
    }
  };

  const handleDisputeCreated = (bookingId: string, disputeId: string) => {
    setDisputeIdsByBooking((prev) => {
      const next = { ...prev, [bookingId]: disputeId };
      try {
        window.sessionStorage.setItem(DISPUTE_MAP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors.
      }
      return next;
    });
  };

  const handleReviewSubmitted = (bookingId: string, message: string) => {
    setReviewedIds((prev) => {
      const next = new Set(prev);
      next.add(bookingId);
      return next;
    });
    setBannerMessage(message);
  };

  const handleEraseAccount = async () => {
    setEraseError(null);
    if (eraseConfirmInput.trim().toUpperCase() !== 'ERASE') {
      setEraseError('Please type ERASE to confirm account anonymization.');
      return;
    }
    try {
      await eraseAccountMutation.mutateAsync();
      await logout();
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setEraseError(err.message);
      } else {
        setEraseError('Unable to erase your account right now. Please try again.');
      }
    }
  };

  const tabs: Array<{ key: BookingTabKey; label: string; count: number }> = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { key: 'past', label: 'Past', count: counts.past },
    { key: 'canceled_expired', label: 'Canceled & Expired', count: counts.canceled_expired },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Customer Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Welcome back{user?.fullName ? `, ${user.fullName}` : ''}. Manage bookings, escrow
            releases, reschedules, disputes, and reviews.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          Browse Services
        </Link>
      </header>

      {bannerMessage ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {bannerError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="text-xs font-semibold text-rose-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Bookings Tabs & List */}
      <section aria-label="My Bookings" className="space-y-5">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  selected
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    selected ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {bookingsQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : bookingsQuery.isError ? (
          <ErrorState
            title="Could not load your bookings"
            message={bookingsQuery.error?.message ?? 'An unexpected error occurred.'}
            onRetry={() => void bookingsQuery.refetch()}
          />
        ) : allBookings.length === 0 ? (
          <EmptyState
            title="You have no bookings yet"
            description="Find trusted cleaning, plumbing, electrical, or tutoring providers protected by upfront escrow."
            actionLabel="Explore Marketplace"
            actionTo="/"
          />
        ) : filteredBookings.length === 0 ? (
          <EmptyState
            title="No bookings in this view"
            description="Try switching tabs or book a new local service."
            actionLabel="View All Bookings"
            onAction={() => setActiveTab('all')}
          />
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                isConfirmingCompletion={confirmingBookingId === booking.id}
                isReviewed={reviewedIds.has(booking.id)}
                onConfirmCompletion={(target) => void handleConfirmCompletion(target)}
                onOpenModal={setActiveModal}
              />
            ))}
          </div>
        )}
      </section>

      {/* Privacy & Account Erasure */}
      <section className="rounded-2xl border border-rose-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Privacy &amp; Account Erasure
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Permanently anonymize your personal profile (name, email, phone, and login
              credentials) while preserving legally required financial ledger references. This
              action cannot be undone and signs you out immediately.
            </p>
          </div>
          {!showEraseConfirm ? (
            <button
              type="button"
              onClick={() => {
                setShowEraseConfirm(true);
                setEraseError(null);
              }}
              className="shrink-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Erase &amp; Anonymize My Account
            </button>
          ) : null}
        </div>

        {showEraseConfirm ? (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50/70 p-4">
            <p className="text-sm font-semibold text-rose-950">
              Confirm permanent account erasure
            </p>
            <p className="mt-1 text-xs text-rose-900">
              Type <strong>ERASE</strong> below and confirm to anonymize your account via{' '}
              <span className="font-mono">DELETE /api/v1/users/me</span>.
            </p>
            {eraseError ? (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-rose-800"
              >
                {eraseError}
              </div>
            ) : null}
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="text"
                value={eraseConfirmInput}
                onChange={(e) => setEraseConfirmInput(e.target.value)}
                placeholder="Type ERASE to confirm"
                aria-label="Type ERASE to confirm account erasure"
                className="rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-rose-500"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleEraseAccount()}
                  disabled={eraseAccountMutation.isPending}
                  className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-800 disabled:opacity-60"
                >
                  {eraseAccountMutation.isPending
                    ? 'Erasing Account...'
                    : 'Confirm Erase & Sign Out'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEraseConfirm(false);
                    setEraseConfirmInput('');
                    setEraseError(null);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Active Modals */}
      {activeModal?.kind === 'reschedule' ? (
        <RescheduleModal
          booking={activeModal.booking}
          onClose={() => setActiveModal(null)}
          onRescheduled={(msg) => setBannerMessage(msg)}
        />
      ) : null}

      {activeModal?.kind === 'cancel' ? (
        <CancelModal
          booking={activeModal.booking}
          onClose={() => setActiveModal(null)}
          onCanceled={(msg) => setBannerMessage(msg)}
        />
      ) : null}

      {activeModal?.kind === 'dispute' ? (
        <DisputeModal
          booking={activeModal.booking}
          knownDisputeId={disputeIdsByBooking[activeModal.booking.id]}
          onDisputeCreated={handleDisputeCreated}
          onClose={() => setActiveModal(null)}
        />
      ) : null}

      {activeModal?.kind === 'review' ? (
        <ReviewModal
          booking={activeModal.booking}
          onClose={() => setActiveModal(null)}
          onSubmitted={handleReviewSubmitted}
        />
      ) : null}

      {activeModal?.kind === 'held_payment' ? (
        <HeldPaymentModal
          booking={activeModal.booking}
          onClose={() => setActiveModal(null)}
          onNotice={(msg) => setBannerMessage(msg)}
        />
      ) : null}
    </div>
  );
}
