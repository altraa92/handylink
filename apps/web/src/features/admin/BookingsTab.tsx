import type { BookingStatus } from '@handylink/shared';
import { useState } from 'react';
import { useAdminBookings, useApproveManualPayment, useRejectManualPayment } from './api';
import type { AdminBooking } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FilterChip,
  FormField,
  Modal,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  formatMoney,
  inputClass,
  secondaryButtonClass,
  successButtonClass,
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

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {approveMutation.isError ? <ErrorMessage message={approveMutation.error.message} /> : null}

      <SectionCard
        title="Bookings & Manual Transfers"
        description="Approve or reject bank-transfer proofs waiting for manual review. Rejecting a proof expires the booking and frees the provider slot."
        actions={
          <span className="text-xs font-semibold text-slate-500">
            {bookingsQuery.data?.meta.total ?? 0} booking
            {(bookingsQuery.data?.meta.total ?? 0) === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2">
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
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Booking
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Participants
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Schedule
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Amount
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Payment
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookingsQuery.data.data.map((booking) => {
                  const isBusy =
                    approveMutation.isPending && approveMutation.variables === booking.id;
                  return (
                    <tr key={booking.id} className="align-top hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <p className="font-mono text-xs font-bold text-slate-900">
                          {booking.bookingCode}
                        </p>
                        <p className="mt-0.5 max-w-[14rem] truncate text-[11px] text-slate-500">
                          {booking.serviceTitle}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{booking.customerName}</p>
                        <p className="text-[11px] text-slate-500">{booking.customerEmail}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Provider: <span className="font-medium">{booking.providerName}</span>
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        <p>{formatDateTime(booking.startsAt)}</p>
                        <p className="text-[11px] text-slate-500">
                          ends {formatDateTime(booking.endsAt)}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-mono font-bold text-slate-900">
                          {formatMoney(booking.priceMinor)}
                        </p>
                        <p className="text-[11px] uppercase text-slate-500">{booking.currency}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-slate-700">{booking.paymentProvider ?? '—'}</p>
                        {booking.manualBankRef ? (
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            ref {booking.manualBankRef}
                          </p>
                        ) : null}
                        {booking.manualProofS3Key ? (
                          <span className="mt-1 inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                            Proof on file
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={booking.status} />
                        {booking.manualRejectionReason ? (
                          <p className="mt-1 max-w-[12rem] text-[11px] text-rose-700">
                            {booking.manualRejectionReason}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        {booking.status === 'payment_pending_review' ? (
                          <div className="flex flex-col items-stretch gap-2">
                            <button
                              type="button"
                              onClick={() => approve(booking)}
                              disabled={isBusy}
                              className={successButtonClass}
                            >
                              {isBusy ? 'Approving…' : 'Approve Manual Payment'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openReject(booking)}
                              disabled={isBusy}
                              className={dangerButtonClass}
                            >
                              Reject Manual Payment
                            </button>
                          </div>
                        ) : (
                          <p className="text-right text-[11px] text-slate-400">No action needed</p>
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

      {rejectTarget ? (
        <Modal
          title={`Reject manual payment — ${rejectTarget.bookingCode}`}
          description="The booking transitions to expired and the provider slot is released. The customer is notified with this reason."
          onClose={closeReject}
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
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <dt className="text-slate-500">Amount</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {formatMoney(rejectTarget.priceMinor)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Bank reference</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {rejectTarget.manualBankRef ?? '—'}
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
        </Modal>
      ) : null}
    </div>
  );
}
