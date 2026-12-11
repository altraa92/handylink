import { formatMinorUsd, type BookingStatus } from '@handylink/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { ApiClientError } from '../../api/client';
import {
  CategoryIcon,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconLock,
  IconStar,
} from '../../components/BrandSvg';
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
const ESCROW_PROTECTED_STATUSES = new Set<BookingStatus>([
  'confirmed',
  'in_progress',
  'disputed',
]);

function statusLeftAccent(status: BookingStatus): string {
  switch (status) {
    case 'confirmed':
    case 'in_progress':
      return 'border-l-pine';
    case 'completed':
      return 'border-l-trust';
    case 'held':
    case 'payment_pending_review':
      return 'border-l-amber-warm';
    case 'disputed':
    case 'orphaned_payment':
      return 'border-l-danger';
    default:
      return 'border-l-line-strong';
  }
}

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

const compactDangerBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-soft/75';
const compactAmberBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-line bg-amber-soft px-3 py-1.5 text-xs font-semibold text-amber-warm transition hover:bg-amber-soft/75';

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
    <article
      className={`hl-card border-l-4 p-5 transition hover:border-line-strong ${statusLeftAccent(booking.status)}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={booking.status} />
            <span className="hl-num rounded-md bg-linen px-2 py-0.5 text-[11px] font-bold text-ink-secondary">
              {booking.bookingCode}
            </span>
          </div>

          <div className="flex items-start gap-2.5">
            {service ? (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-linen/70 text-pine">
                <CategoryIcon category={service.category} className="h-4 w-4" />
              </span>
            ) : null}
            <div className="min-w-0">
              <h3 className="text-base font-bold text-ink">
                <Link to={`/services/${booking.serviceId}`} className="transition hover:text-copper">
                  {service?.title ?? `Service Booking (${booking.bookingCode})`}
                </Link>
              </h3>
              {service ? (
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Provider: <span className="font-semibold text-ink">{service.provider.fullName}</span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1 pt-0.5 text-xs">
            <p className="flex items-center gap-1.5 text-ink-secondary">
              <IconClock className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span>
                <strong className="font-semibold text-ink">Scheduled:</strong>{' '}
                <span className="hl-num text-[12px]">
                  {formatBookingDateTime(booking.startsAt, booking.customerTimezone)}
                </span>
              </span>
            </p>
            {showProviderZone ? (
              <p className="pl-5 text-[11px] text-ink-muted">
                Provider local:{' '}
                <span className="hl-num">
                  {formatBookingDateTime(booking.startsAt, booking.providerTimezone)}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-0.5 sm:items-end">
          <span className="hl-num text-xl font-extrabold tracking-tight text-ink">
            {formatMinorUsd(booking.priceMinor)}
          </span>
          <span className="hl-eyebrow text-[9px] text-ink-muted">{booking.currency} Escrow</span>
        </div>
      </div>

      {/* Contextual Action Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
        {booking.status === 'held' ? (
          <>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'held_payment', booking })}
              className="hl-btn-primary px-3 py-1.5 text-xs"
            >
              Retry Payment / Upload Proof
            </button>
            <Link
              to={`/bookings/${booking.id}/checkout-return`}
              className="hl-btn-secondary px-3 py-1.5 text-xs"
            >
              Checkout Status
            </Link>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'cancel', booking })}
              className={compactDangerBtn}
            >
              Cancel Hold
            </button>
          </>
        ) : null}

        {booking.status === 'payment_pending_review' ? (
          <>
            <Link
              to={`/bookings/${booking.id}/checkout-return`}
              className={compactAmberBtn}
            >
              View Transfer Status
            </Link>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'cancel', booking })}
              className={compactDangerBtn}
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
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-trust px-3.5 py-1.5 text-xs font-semibold text-white shadow-card transition hover:bg-trust/90 disabled:opacity-55"
            >
              <IconCheck className="h-3.5 w-3.5" />
              {isConfirmingCompletion ? 'Confirming...' : 'Confirm Job Completed'}
            </button>
            {booking.status === 'confirmed' ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenModal({ kind: 'reschedule', booking })}
                  className="hl-btn-secondary px-3 py-1.5 text-xs"
                >
                  Reschedule
                </button>
                <button
                  type="button"
                  onClick={() => onOpenModal({ kind: 'cancel', booking })}
                  className={compactDangerBtn}
                >
                  Cancel
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'dispute', booking })}
              className={compactAmberBtn}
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
              className="hl-btn-primary px-3 py-1.5 text-xs disabled:bg-linen disabled:text-ink-muted disabled:shadow-none"
            >
              <IconStar className="h-3.5 w-3.5" filled={!isReviewed} />
              {isReviewed ? 'Review Submitted' : 'Leave Verified Review'}
            </button>
            <button
              type="button"
              onClick={() => onOpenModal({ kind: 'dispute', booking })}
              className={compactAmberBtn}
            >
              Open Dispute
            </button>
          </>
        ) : null}

        {booking.status === 'disputed' ? (
          <button
            type="button"
            onClick={() => onOpenModal({ kind: 'dispute', booking })}
            className={compactDangerBtn}
          >
            Upload Dispute Evidence
          </button>
        ) : null}

        {CANCELED_EXPIRED_STATUSES.has(booking.status) ? (
          <Link
            to={`/services/${booking.serviceId}/book`}
            className="hl-btn-secondary border-pine-mist bg-pine-soft/60 px-3 py-1.5 text-xs text-pine hover:bg-pine-soft"
          >
            Book Again <IconArrowRight className="h-3.5 w-3.5" />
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
    let completed = 0;
    let escrowProtected = 0;
    for (const b of allBookings) {
      if (UPCOMING_STATUSES.has(b.status)) upcoming += 1;
      else if (PAST_STATUSES.has(b.status)) past += 1;
      else if (CANCELED_EXPIRED_STATUSES.has(b.status)) canceledExpired += 1;

      if (b.status === 'completed') completed += 1;
      if (ESCROW_PROTECTED_STATUSES.has(b.status)) escrowProtected += 1;
    }
    return {
      all: allBookings.length,
      upcoming,
      past,
      canceled_expired: canceledExpired,
      completed,
      escrowProtected,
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
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="hl-eyebrow text-copper">Customer workspace</p>
            <h1 className="mt-1 text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-[34px]">
              Customer <span className="font-serif font-normal italic">Dashboard</span>
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Welcome back{user?.fullName ? `, ${user.fullName}` : ''}. Manage bookings, escrow
              releases, reschedules, disputes, and reviews.
            </p>
          </div>
          <Link to="/" className="hl-btn-primary shrink-0">
            Browse Services <IconArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="hl-card flex items-center justify-between px-4 py-3">
            <div>
              <p className="hl-eyebrow text-[10px] text-ink-muted">Upcoming</p>
              <p className="hl-num mt-0.5 text-2xl font-extrabold text-ink">{counts.upcoming}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-linen text-pine">
              <IconClock className="h-4 w-4" />
            </span>
          </div>
          <div className="hl-card flex items-center justify-between px-4 py-3">
            <div>
              <p className="hl-eyebrow text-[10px] text-ink-muted">Completed</p>
              <p className="hl-num mt-0.5 text-2xl font-extrabold text-ink">{counts.completed}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-trust-soft text-trust">
              <IconCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="hl-card flex items-center justify-between px-4 py-3">
            <div>
              <p className="hl-eyebrow text-[10px] text-ink-muted">Escrow protected</p>
              <p className="hl-num mt-0.5 text-2xl font-extrabold text-trust">
                {counts.escrowProtected}
              </p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-trust-soft text-trust">
              <IconLock className="h-4 w-4" />
            </span>
          </div>
        </div>
      </header>

      {bannerMessage ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-trust-line bg-trust-soft px-4 py-3 text-sm text-trust"
        >
          <span className="flex items-center gap-2 font-medium">
            <IconCheck className="h-4 w-4 shrink-0" />
            {bannerMessage}
          </span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="shrink-0 text-xs font-bold text-trust hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {bannerError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <span className="font-medium">{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="shrink-0 text-xs font-bold text-danger hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Bookings Tabs & List */}
      <section aria-label="My Bookings" className="space-y-4">
        <div
          className="inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-linen p-1"
          role="tablist"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                  selected
                    ? 'bg-surface text-ink shadow-card'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`hl-num rounded-full px-2 py-0.5 text-[11px] ${
                    selected ? 'bg-pine text-white' : 'bg-linen-deep text-ink-muted'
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
          <div className="space-y-3.5">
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
      <section className="hl-card border-danger-line bg-danger-soft/50 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="hl-eyebrow text-danger">Data &amp; privacy</p>
            <h2 className="mt-1 text-base font-bold text-ink">
              Privacy &amp; Account Erasure
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-ink-secondary sm:text-sm">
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
              className="shrink-0 rounded-xl border border-danger-line bg-surface px-4 py-2.5 text-xs font-bold text-danger shadow-card transition hover:bg-danger-soft sm:text-sm"
            >
              Erase &amp; Anonymize My Account
            </button>
          ) : null}
        </div>

        {showEraseConfirm ? (
          <div className="mt-5 rounded-xl border border-danger-line bg-surface p-4">
            <p className="text-sm font-bold text-ink">
              Confirm permanent account erasure
            </p>
            <p className="mt-1 text-xs leading-5 text-ink-secondary">
              Type <strong className="hl-num text-danger">ERASE</strong> below and confirm to
              anonymize your account via{' '}
              <span className="hl-num rounded bg-linen px-1.5 py-0.5 text-[11px] text-ink">
                DELETE /api/v1/users/me
              </span>
              .
            </p>
            {eraseError ? (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger"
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
                className="hl-input hl-num max-w-xs border-danger-line focus:border-danger"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleEraseAccount()}
                  disabled={eraseAccountMutation.isPending}
                  className="inline-flex items-center justify-center rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-danger/90 disabled:opacity-55"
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
                  className="hl-btn-secondary"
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
