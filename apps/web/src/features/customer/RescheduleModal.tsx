import { DateTime } from 'luxon';
import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import {
  formatBookingDateTime,
  formatSlotLabel,
  useCustomerBookingDetail,
  useRescheduleBookingMutation,
  useRescheduleSlots,
  type CustomerBookingListItemDto,
  type SlotItemDto,
} from './api';
import { ModalShell } from './ModalShell';

export interface RescheduleModalProps {
  booking: CustomerBookingListItemDto;
  onClose: () => void;
  onRescheduled: (message: string) => void;
}

export function RescheduleModal({ booking, onClose, onRescheduled }: RescheduleModalProps) {
  const initialDate =
    DateTime.fromISO(booking.startsAt, { zone: 'utc' })
      .setZone(booking.customerTimezone)
      .toISODate() ??
    DateTime.now().setZone(booking.customerTimezone).toISODate() ??
    '2026-01-01';
  const todayInCustomerTz =
    DateTime.now().setZone(booking.customerTimezone).toISODate() ?? '2026-01-01';

  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedSlot, setSelectedSlot] = useState<SlotItemDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const detailQuery = useCustomerBookingDetail(booking.id);
  const slotsQuery = useRescheduleSlots({
    providerId: booking.providerId,
    serviceId: booking.serviceId,
    date: selectedDate,
    tz: booking.customerTimezone,
    enabled: Boolean(selectedDate),
  });
  const rescheduleMutation = useRescheduleBookingMutation();

  const detail = detailQuery.data?.booking;
  const hoursUntilStart = (Date.parse(booking.startsAt) - Date.now()) / 3_600_000;
  const cutoffHours = detail?.cancellationPolicySnapshot.partialRefundHours;
  const isPastCutoff = cutoffHours !== undefined && hoursUntilStart < cutoffHours;

  const slots = slotsQuery.data?.slots ?? [];
  const providerTz = slotsQuery.data?.providerTimezone ?? booking.providerTimezone;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    setFormError(null);
    try {
      await rescheduleMutation.mutateAsync({
        bookingId: booking.id,
        startsAtUtc: selectedSlot.startsAtUtc,
      });
      onRescheduled(
        `Booking ${booking.bookingCode} rescheduled to ${formatBookingDateTime(
          selectedSlot.startsAtUtc,
          booking.customerTimezone,
        )}.`,
      );
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to reschedule this booking right now.');
      }
      void slotsQuery.refetch();
    }
  };

  return (
    <ModalShell
      title="Reschedule Booking"
      subtitle={`Booking ${booking.bookingCode} · Current time: ${formatBookingDateTime(
        booking.startsAt,
        booking.customerTimezone,
      )}`}
      onClose={onClose}
    >
      {detailQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : isPastCutoff ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            Rescheduling is no longer available within {cutoffHours} hours of the scheduled start
            time under this booking&apos;s cancellation policy.
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reschedule-date" className="block text-sm font-medium text-slate-700">
              Select New Date ({booking.customerTimezone})
            </label>
            <input
              id="reschedule-date"
              type="date"
              required
              min={todayInCustomerTz}
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedSlot(null);
                setFormError(null);
              }}
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Available Slots</p>
            {slotsQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : slotsQuery.isError ? (
              <ErrorState
                message={slotsQuery.error?.message ?? 'Failed to load available slots.'}
                onRetry={() => void slotsQuery.refetch()}
              />
            ) : slots.length === 0 ? (
              <EmptyState
                title="No slots available"
                description={`No open times found on ${selectedDate}. Try picking another date.`}
              />
            ) : (
              <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {slots.map((slot) => {
                  const isSelected = selectedSlot?.startsAtUtc === slot.startsAtUtc;
                  return (
                    <button
                      key={slot.startsAtUtc}
                      type="button"
                      onClick={() => {
                        setSelectedSlot(slot);
                        setFormError(null);
                      }}
                      aria-pressed={isSelected}
                      className={`rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900">
                        {formatSlotLabel(slot.startsAtUtc, booking.customerTimezone)}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Provider: {formatSlotLabel(slot.startsAtUtc, providerTz)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {formError}
            </div>
          ) : null}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedSlot || rescheduleMutation.isPending}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {rescheduleMutation.isPending ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}
