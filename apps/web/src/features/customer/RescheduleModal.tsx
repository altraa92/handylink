import { DateTime } from 'luxon';
import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { IconCheck } from '../../components/BrandSvg';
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
      eyebrow="Schedule adjustment"
      title="Reschedule Booking"
      subtitle={`Booking ${booking.bookingCode} · Current: ${formatBookingDateTime(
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
            className="rounded-xl border border-amber-line bg-amber-soft p-4 text-sm leading-6 text-ink"
          >
            Rescheduling is no longer available within{' '}
            <span className="hl-num font-bold">{cutoffHours}</span> hours of the scheduled start
            time under this booking&apos;s cancellation policy.
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="hl-btn-secondary">
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reschedule-date" className="mb-1.5 block text-xs font-bold text-ink-secondary">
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
              className="hl-input hl-num"
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-bold text-ink-secondary">Available Slots</p>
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
                      className={`group flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        isSelected
                          ? 'border-pine bg-pine text-white shadow-card'
                          : 'border-line bg-surface text-ink hover:border-pine hover:shadow-card'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="hl-num block text-xs font-bold">
                          {formatSlotLabel(slot.startsAtUtc, booking.customerTimezone)}
                        </span>
                        <span
                          className={`mt-0.5 block truncate text-[11px] ${
                            isSelected ? 'text-white/70' : 'text-ink-muted'
                          }`}
                        >
                          Provider ·{' '}
                          <span className="hl-num">{formatSlotLabel(slot.startsAtUtc, providerTz)}</span>
                        </span>
                      </span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-white/30 bg-white/15 text-white'
                            : 'border-line text-transparent group-hover:border-pine-mist'
                        }`}
                      >
                        <IconCheck className="h-3 w-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {formError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2.5 border-t border-line pt-4">
            <button type="button" onClick={onClose} className="hl-btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedSlot || rescheduleMutation.isPending}
              className="hl-btn-primary"
            >
              {rescheduleMutation.isPending ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}
