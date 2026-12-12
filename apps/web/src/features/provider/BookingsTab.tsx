import { formatMinorUsd } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../../api/client';
import { StatusBadge } from '../../components/States';
import { describeError, formatUtcTimestamp, providerKeys, useProviderBookings } from './api';
import type { ProviderBookingDto } from './types';
import {
  ConfirmDialog,
  FeedbackNotice,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  dangerButtonClass,
  SectionCard,
  TabStateView,
  type Feedback,
} from './ui';

export function BookingsTab() {
  const queryClient = useQueryClient();
  const bookingsQuery = useProviderBookings();
  const bookings = bookingsQuery.data?.bookings ?? [];

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingCancel, setPendingCancel] = useState<ProviderBookingDto | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<ProviderBookingDto | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.bookings });
  };

  const startJob = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ booking: ProviderBookingDto }>(`/api/v1/bookings/${id}/start`, {
        method: 'POST',
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Job started. The escrow release window is now active.' });
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const cancelBooking = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ booking: ProviderBookingDto }>(`/api/v1/bookings/${id}/cancel`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Booking canceled. A full refund was issued to the customer.' });
      setPendingCancel(null);
      refresh();
    },
    onError: (error) => {
      setFeedback({ kind: 'error', text: describeError(error) });
      setPendingCancel(null);
    },
  });

  const openDispute = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch<{ dispute: { id: string } }>(`/api/v1/bookings/${id}/disputes`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Dispute opened. Our support team will review it.' });
      setDisputeTarget(null);
      setDisputeReason('');
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const submitDispute = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!disputeTarget) return;
    const reason = disputeReason.trim();
    if (reason.length < 10) {
      setFeedback({ kind: 'error', text: 'Please describe the issue in at least 10 characters.' });
      return;
    }
    openDispute.mutate({ id: disputeTarget.id, reason });
  };

  const canDispute = (status: string) =>
    status === 'confirmed' || status === 'in_progress' || status === 'completed';

  return (
    <div className="space-y-5">
      <FeedbackNotice feedback={feedback} />

      <TabStateView
        isLoading={bookingsQuery.isPending}
        isError={bookingsQuery.isError}
        errorMessage={describeError(bookingsQuery.error)}
        onRetry={() => void bookingsQuery.refetch()}
        isEmpty={bookings.length === 0}
        emptyTitle="No bookings yet"
        emptyDescription="Bookings from customers will appear here once they reserve one of your services."
        skeletonVariant="list"
        skeletonRows={4}
      >
        <SectionCard
          title="Your bookings"
          description="Start confirmed jobs, cancel with an explicit refund warning, or open a dispute."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-linen/60 text-[11px] uppercase tracking-wider text-ink-muted">
                  <th className="py-2 pr-4 font-bold">Booking</th>
                  <th className="py-2 pr-4 font-bold">When (UTC)</th>
                  <th className="py-2 pr-4 font-bold">Price</th>
                  <th className="py-2 pr-4 font-bold">Status</th>
                  <th className="py-2 pr-4 font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {bookings.map((booking) => (
                  <tr key={booking.id} className="transition hover:bg-linen/40">
                    <td className="py-3 pr-4">
                      <span className="hl-num text-xs font-bold text-ink">{booking.bookingCode}</span>
                    </td>
                    <td className="hl-num py-3 pr-4 text-ink-secondary">
                      {formatUtcTimestamp(booking.startsAt)}
                    </td>
                    <td className="hl-num py-3 pr-4 font-semibold text-ink">
                      {formatMinorUsd(booking.priceMinor)}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={booking.status} />
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-2">
                        {booking.status === 'confirmed' ? (
                          <button
                            type="button"
                            className={primaryButtonClass}
                            disabled={startJob.isPending}
                            onClick={() => startJob.mutate(booking.id)}
                          >
                            Start Job
                          </button>
                        ) : null}
                        {canDispute(booking.status) ? (
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            onClick={() => {
                              setDisputeTarget(booking);
                              setDisputeReason('');
                            }}
                          >
                            Open Dispute
                          </button>
                        ) : null}
                        {!['completed', 'canceled_by_provider', 'canceled_by_customer', 'expired', 'disputed'].includes(
                          booking.status,
                        ) ? (
                          <button
                            type="button"
                            className={dangerButtonClass}
                            onClick={() => setPendingCancel(booking)}
                          >
                            Cancel Booking
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </TabStateView>

      {pendingCancel ? (
        <ConfirmDialog
          title="Cancel this booking?"
          destructive
          busy={cancelBooking.isPending}
          confirmLabel="Yes, cancel booking"
          cancelLabel="Keep booking"
          message={
            <div className="space-y-2">
              <p>
                Booking <span className="hl-num font-semibold text-ink">{pendingCancel.bookingCode}</span>{' '}
                will be canceled.
              </p>
              <p className="rounded-xl border border-danger-line bg-danger-soft p-3 font-medium text-danger">
                Provider cancellation triggers a 100% refund to the customer and adds a cancellation
                strike to your account. Repeated strikes may limit your provider privileges.
              </p>
            </div>
          }
          onConfirm={() => cancelBooking.mutate(pendingCancel.id)}
          onCancel={() => setPendingCancel(null)}
        />
      ) : null}

      {disputeTarget ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-pine/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Open a dispute"
        >
          <form onSubmit={submitDispute} className="hl-card w-full max-w-lg p-6 shadow-lift">
            <div className="mb-4 flex items-center gap-2.5">
              <span aria-hidden="true" className="h-5 w-[3px] rounded-full bg-copper" />
              <h2 className="font-serif text-xl font-semibold text-ink">Open a dispute</h2>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-secondary">
              Booking <span className="hl-num font-semibold text-ink">{disputeTarget.bookingCode}</span>.
              Describe what went wrong so our team can review the escrow release.
            </p>
            <div className="mt-4">
              <Field label="Reason" hint="At least 10 characters.">
                <textarea
                  className={`${inputClass} min-h-28`}
                  minLength={10}
                  maxLength={2000}
                  required
                  value={disputeReason}
                  onChange={(event) => setDisputeReason(event.target.value)}
                />
              </Field>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => setDisputeTarget(null)}
              >
                Back
              </button>
              <button type="submit" className={primaryButtonClass} disabled={openDispute.isPending}>
                {openDispute.isPending ? 'Submitting…' : 'Submit dispute'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
