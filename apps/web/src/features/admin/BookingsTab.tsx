import type { BookingStatus } from '@handylink/shared';
import { useState } from 'react';
import { useAdminBookings, useApproveManualPayment, useRejectManualPayment } from './api';
import type { AdminBooking } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FilterChip,
  FormField,
  ModalShell,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  formatMoney,
  inputClass,
  secondaryButtonClass,
  successButtonClass,
  tableClass,
  tableDangerActionClass,
  tableRowClass,
  tableTrustActionClass,
  tdClass,
  thClass,
} from './ui';

type BookingFilter = 'all' | BookingStatus;

const BOOKING_FILTERS: Array<{ value: BookingFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'payment_pending_review', label: 'Payment pending review' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'completed', label: 'Completed' },
  { value: 'orphaned_payment', label: 'Orphaned payment' },
];

export function BookingsTab() {
  const [filter, setFilter] = useState<BookingFilter>('all');
  const bookingsQuery = useAdminBookings(filter === 'all' ? undefined : filter);
  const approveMutation = useApproveManualPayment();
  const rejectMutation = useRejectManualPayment();

  const [rejectTarget, setRejectTarget] = useState<AdminBooking | null>(null);
  const [approveTarget, setApproveTarget] = useState<AdminBooking | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const approve = (booking: AdminBooking) => {
    setNotice(null);
    approveMutation.mutate(booking.id, {
      onSuccess: () => {
        setNotice(`Manual payment approved — booking ${booking.bookingCode} is now confirmed.`);
      },
    });
  };

  const openApprove = (booking: AdminBooking) => {
    setApproveTarget(booking);
    approveMutation.reset();
  };

  const closeApprove = () => {
    setApproveTarget(null);
  };

  const submitApprove = () => {
    if (!approveTarget) return;
    approve(approveTarget);
    closeApprove();
  };

  const openReject = (booking: AdminBooking) => {
    setRejectTarget(booking);
    setRejectReason('');
    rejectMutation.reset();
  };

  const closeReject = () => {
    setRejectTarget(null);
    setRejectReason('');
  };

  const submitReject = () => {
    if (!rejectTarget || rejectReason.trim().length === 0) return;
    setNotice(null);
    rejectMutation.mutate(
      { bookingId: rejectTarget.id, reason: rejectReason.trim() },
      {
        onSuccess: () => {
          setNotice(
            `Manual payment rejected — booking ${rejectTarget.bookingCode} expired and the slot was released.`,
          );
          closeReject();
        },
      },
    );
  };

  const totalBookings = bookingsQuery.data?.meta.total ?? 0;

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {approveMutation.isError ? <ErrorMessage message={approveMutation.error.message} /> : null}

      <SectionCard
        title="Bookings & Manual Transfers"
        description="Approve or reject bank-transfer proofs waiting for manual review. Rejecting a proof expires the booking and frees the provider slot."
        actions={
          <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
            {totalBookings} booking{totalBookings === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          {BOOKING_FILTERS.map((option) => (
            <FilterChip
              key={option.value}
              label={option.label}
              active={filter === option.value}
              onClick={() => setFilter(option.value)}
            />
          ))}
        </div>

        {bookingsQuery.isPending ? <LoadingSkeleton rows={5} /> : null}

        {bookingsQuery.isError ? (
          <ErrorState
            title="Could not load bookings"
            message={bookingsQuery.error.message}
            onRetry={() => {
              void bookingsQuery.refetch();
            }}
          />
        ) : null}

        {bookingsQuery.data && bookingsQuery.data.data.length === 0 ? (
          <EmptyState
            title="No bookings for this filter"
            description="Try another status filter or wait for new bookings to arrive."
          />
        ) : null}

        {bookingsQuery.data && bookingsQuery.data.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Booking
                  </th>
                  <th scope="col" className={thClass}>
                    Participants
                  </th>
                  <th scope="col" className={thClass}>
                    Schedule
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Amount
                  </th>
                  <th scope="col" className={thClass}>
                    Payment
                  </th>
                  <th scope="col" className={thClass}>
                    Status
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {bookingsQuery.data.data.map((booking) => {
                  const isBusy =
                    approveMutation.isPending && approveMutation.variables === booking.id;
                  const awaitingReview = booking.status === 'payment_pending_review';
                  return (
                    <tr
                      key={booking.id}
                      className={`${tableRowClass} ${awaitingReview ? 'bg-amber-soft/40' : ''}`}
                    >
                      <td className={tdClass}>
                        <p className="hl-num text-[11.5px] font-bold text-ink">
                          {booking.bookingCode}
                        </p>
                        <p className="mt-0.5 max-w-[14rem] truncate text-[10.5px] text-ink-muted">
                          {booking.serviceTitle}
                        </p>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[12px] font-semibold text-ink">{booking.customerName}</p>
                        <p className="text-[10.5px] text-ink-muted">{booking.customerEmail}</p>
                        <p className="mt-0.5 text-[10.5px] text-ink-faint">
                          Provider:{' '}
                          <span className="font-medium text-ink-secondary">{booking.providerName}</span>
                        </p>
                      </td>
                      <td className={tdClass}>
                        <p className="hl-num text-[11px] text-ink-secondary">
                          {formatDateTime(booking.startsAt)}
                        </p>
                        <p className="hl-num text-[10px] text-ink-faint">
                          ends {formatDateTime(booking.endsAt)}
                        </p>
                      </td>
                      <td className={`${tdClass} text-right`}>
                        <p className="hl-num text-[11.5px] font-bold text-ink">
                          {formatMoney(booking.priceMinor)}
                        </p>
                        <p className="text-[10px] text-ink-faint uppercase">{booking.currency}</p>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[11px] text-ink-secondary">
                          {booking.paymentProvider ?? '—'}
                        </p>
                        {booking.manualBankRef ? (
                          <p className="hl-num mt-0.5 text-[10.5px] text-ink-muted">
                            ref {booking.manualBankRef}
                          </p>
                        ) : null}
                        {booking.manualProofS3Key ? (
                          <span className="mt-1 inline-flex rounded-md border border-copper-line bg-copper-soft px-1.5 py-0.5 text-[10px] font-semibold text-copper">
                            Proof on file
                          </span>
                        ) : null}
                      </td>
                      <td className={tdClass}>
                        <StatusBadge status={booking.status} />
                        {booking.manualRejectionReason ? (
                          <p className="mt-1 max-w-[12rem] text-[10.5px] leading-4 text-danger">
                            {booking.manualRejectionReason}
                          </p>
                        ) : null}
                      </td>
                      <td className={`${tdClass} text-right`}>
                        {awaitingReview ? (
                          <div className="flex flex-col items-stretch gap-1.5">
                            <button
                              type="button"
                              onClick={() => openApprove(booking)}
                              disabled={isBusy}
                              className={tableTrustActionClass}
                            >
                              {isBusy ? 'Approving…' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openReject(booking)}
                              disabled={isBusy}
                              className={tableDangerActionClass}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <p className="text-[10.5px] text-ink-faint">No action needed</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </SectionCard>

      {approveTarget ? (
        <ModalShell
          title={`Approve manual payment — ${approveTarget.bookingCode}`}
          description="Confirming captures the manual transfer, confirms the booking and posts the escrow ledger legs atomically."
          onClose={closeApprove}
          footer={
            <>
              <button type="button" onClick={closeApprove} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitApprove}
                disabled={approveMutation.isPending}
                className={successButtonClass}
              >
                {approveMutation.isPending ? 'Approving…' : 'Approve Manual Payment'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {approveMutation.isError ? (
              <ErrorMessage message={approveMutation.error.message} />
            ) : null}
            <div className="rounded-xl border border-trust-line bg-trust-soft px-3.5 py-3">
              <p className="hl-eyebrow text-trust">Funds verified</p>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-secondary">
                The bank reference is matched to the received transfer. Approval moves the booking to
                confirmed and locks the price snapshot.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-linen/50 p-3.5">
              <div>
                <dt className="hl-eyebrow text-ink-muted">Amount</dt>
                <dd className="hl-num mt-0.5 text-sm font-semibold text-ink">
                  {formatMoney(approveTarget.priceMinor)}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">Bank reference</dt>
                <dd className="hl-num mt-0.5 text-sm font-semibold text-ink">
                  {approveTarget.manualBankRef ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">Customer</dt>
                <dd className="mt-0.5 truncate text-[11px] font-medium text-ink-secondary">
                  {approveTarget.customerName}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">Provider</dt>
                <dd className="mt-0.5 truncate text-[11px] font-medium text-ink-secondary">
                  {approveTarget.providerName}
                </dd>
              </div>
            </dl>
          </div>
        </ModalShell>
      ) : null}

      {rejectTarget ? (
        <ModalShell
          title={`Reject manual payment — ${rejectTarget.bookingCode}`}
          description="The booking transitions to expired and the provider slot is released. The customer is notified with this reason."
          onClose={closeReject}
          tone="danger"
          footer={
            <>
              <button type="button" onClick={closeReject} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitReject}
                disabled={rejectMutation.isPending || rejectReason.trim().length === 0}
                className={dangerButtonClass}
              >
                {rejectMutation.isPending ? 'Rejecting…' : 'Reject Manual Payment'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {rejectMutation.isError ? (
              <ErrorMessage message={rejectMutation.error.message} />
            ) : null}
            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-linen/50 p-3.5">
              <div>
                <dt className="hl-eyebrow text-ink-muted">Amount</dt>
                <dd className="hl-num mt-0.5 text-sm font-semibold text-ink">
                  {formatMoney(rejectTarget.priceMinor)}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">Bank reference</dt>
                <dd className="hl-num mt-0.5 text-sm font-semibold text-ink">
                  {rejectTarget.manualBankRef ?? '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="hl-eyebrow text-ink-muted">Customer</dt>
                <dd className="mt-0.5 text-[11.5px] font-medium text-ink-secondary">
                  {rejectTarget.customerName} · {rejectTarget.customerEmail}
                </dd>
              </div>
            </dl>
            <FormField
              label="Rejection reason"
              htmlFor="manual-reject-reason"
              hint="Required. Shared with the customer in-app and by email."
            >
              <textarea
                id="manual-reject-reason"
                rows={4}
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                className={inputClass}
                placeholder="e.g. Bank reference does not match any received transfer."
              />
            </FormField>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
