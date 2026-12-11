import { formatMinorUsd } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { ApiClientError } from '../../api/client';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import {
  formatDateTimeLong,
  formatSlotTime,
  getTimezoneOptions,
  getTodayIsoInZone,
  resolveDefaultTimezone,
  TOS_VERSION,
  useAvailableSlots,
  useBookingService,
  useCreateBookingMutation,
  type BookingCheckoutResponse,
  type BookingRecordDto,
  type CheckoutResultDto,
  type SlotItemDto,
} from './api';
import { HeldCheckoutSection } from './CheckoutPanels';

export function BookingFlowPage() {
  const { id: serviceId } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [customerTimezone, setCustomerTimezone] = useState<string>(() =>
    resolveDefaultTimezone(user?.timezone),
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayIsoInZone(resolveDefaultTimezone(user?.timezone)),
  );
  const [selectedSlot, setSelectedSlot] = useState<SlotItemDto | null>(null);
  const [tosAccepted, setTosAccepted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [heldSession, setHeldSession] = useState<BookingCheckoutResponse | null>(null);

  useEffect(() => {
    if (user?.timezone) {
      const resolved = resolveDefaultTimezone(user.timezone);
      setCustomerTimezone(resolved);
    }
  }, [user?.timezone]);

  const serviceQuery = useBookingService(serviceId);
  const service = serviceQuery.data?.service;

  const slotsQuery = useAvailableSlots({
    providerId: service?.providerId,
    serviceId: service?.id,
    date: selectedDate,
    tz: customerTimezone,
  });

  const createBookingMutation = useCreateBookingMutation();

  const todayInZone = getTodayIsoInZone(customerTimezone);
  const timezoneOptions = getTimezoneOptions(customerTimezone);
  const slotsData = slotsQuery.data;
  const availableSlots = slotsData?.slots ?? [];
  const providerTimezone = slotsData?.providerTimezone ?? 'UTC';

  const handleTimezoneChange = (nextTz: string) => {
    setCustomerTimezone(nextTz);
    setSelectedSlot(null);
    setSubmitError(null);
  };

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedSlot(null);
    setSubmitError(null);
  };

  const handleJumpNextDay = () => {
    const nextDay =
      DateTime.fromISO(selectedDate, { zone: customerTimezone }).plus({ days: 1 }).toISODate() ??
      todayInZone;
    handleDateChange(nextDay);
  };

  const handleCreateHold = async (e: FormEvent) => {
    e.preventDefault();
    if (!service || !selectedSlot) return;
    if (!tosAccepted) {
      setSubmitError('Please accept the Terms of Service before holding this slot.');
      return;
    }

    setSubmitError(null);
    try {
      const result = await createBookingMutation.mutateAsync({
        serviceId: service.id,
        startsAtUtc: selectedSlot.startsAtUtc,
        customerTimezone,
        tosVersion: TOS_VERSION,
      });
      setHeldSession(result);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to reserve this slot right now. Please try another time.');
      }
      void slotsQuery.refetch();
    }
  };

  const handleBookingUpdated = (
    nextBooking: BookingRecordDto,
    nextCheckout?: CheckoutResultDto,
  ) => {
    setHeldSession((prev) =>
      prev
        ? {
            booking: nextBooking,
            checkout: nextCheckout ?? prev.checkout,
          }
        : null,
    );
  };

  const handlePickNewSlot = () => {
    setHeldSession(null);
    setSelectedSlot(null);
    setSubmitError(null);
    void slotsQuery.refetch();
  };

  if (serviceQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton variant="detail" />
      </div>
    );
  }

  if (serviceQuery.isError || !service) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title="Service unavailable"
          message={
            serviceQuery.error?.message ??
            'We could not load this service listing for booking.'
          }
          onRetry={() => void serviceQuery.refetch()}
        />
        <div className="mt-6">
          <Link to="/" className="text-sm font-semibold text-indigo-600 hover:underline">
            ← Back to Discovery
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-sm text-slate-500">
        <Link to="/" className="hover:text-indigo-600">
          Services
        </Link>
        <span>/</span>
        <Link to={`/services/${service.id}`} className="truncate hover:text-indigo-600">
          {service.title}
        </Link>
        <span>/</span>
        <span className="font-medium text-slate-800">Book Slot</span>
      </nav>

      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Book {service.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          With {service.provider.fullName} · {service.durationMinutes} minutes · Protected by
          HandyLink upfront escrow
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Left column: Slot selection or active checkout */}
        <div className="space-y-6 lg:col-span-2">
          {heldSession ? (
            <HeldCheckoutSection
              booking={heldSession.booking}
              checkout={heldSession.checkout}
              onBookingUpdated={handleBookingUpdated}
              onPickNewSlot={handlePickNewSlot}
              rebookTo={`/services/${service.id}/book`}
            />
          ) : (
            <form onSubmit={handleCreateHold} className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-bold text-slate-900">
                  1. Choose Date &amp; Your Timezone
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="booking-date"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Date
                    </label>
                    <input
                      id="booking-date"
                      type="date"
                      required
                      min={todayInZone}
                      value={selectedDate}
                      onChange={(e) => handleDateChange(e.target.value)}
                      className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="booking-timezone"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Your IANA Timezone
                    </label>
                    <select
                      id="booking-timezone"
                      value={customerTimezone}
                      onChange={(e) => handleTimezoneChange(e.target.value)}
                      className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    2. Select an Available Time Slot
                  </h2>
                  {slotsData ? (
                    <span className="text-xs text-slate-500">
                      Provider zone: <strong className="text-slate-700">{providerTimezone}</strong>
                    </span>
                  ) : null}
                </div>

                <div className="mt-4">
                  {slotsQuery.isLoading ? (
                    <LoadingSkeleton rows={4} />
                  ) : slotsQuery.isError ? (
                    <ErrorState
                      title="Could not load time slots"
                      message={
                        slotsQuery.error?.message ??
                        'Unable to fetch available slots for this date.'
                      }
                      onRetry={() => void slotsQuery.refetch()}
                    />
                  ) : availableSlots.length === 0 ? (
                    <EmptyState
                      title="No available slots on this date"
                      description={`No open ${service.durationMinutes}-minute windows were found on ${selectedDate} (${customerTimezone}).`}
                      actionLabel="Check Next Day"
                      onAction={handleJumpNextDay}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {availableSlots.map((slot) => {
                        const isSelected = selectedSlot?.startsAtUtc === slot.startsAtUtc;
                        const customerTime = formatSlotTime(slot.startsAtUtc, customerTimezone);
                        const providerTime = formatSlotTime(slot.startsAtUtc, providerTimezone);
                        return (
                          <button
                            key={slot.startsAtUtc}
                            type="button"
                            onClick={() => {
                              setSelectedSlot(slot);
                              setSubmitError(null);
                            }}
                            aria-pressed={isSelected}
                            className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20'
                                : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
                            }`}
                          >
                            <span className="text-sm font-bold text-slate-900">
                              {customerTime}
                            </span>
                            <span className="mt-1 text-xs text-slate-600">
                              Provider local: {providerTime}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-bold text-slate-900">
                  3. Confirm Terms &amp; Hold Slot
                </h2>

                {submitError ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                  >
                    {submitError}
                  </div>
                ) : null}

                <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={tosAccepted}
                    onChange={(e) => setTosAccepted(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    I agree to the{' '}
                    <Link
                      to="/legal/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      HandyLink Terms of Service
                    </Link>{' '}
                    (version <span className="font-mono text-xs">{TOS_VERSION}</span>) and upfront
                    escrow cancellation policy.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={!selectedSlot || !tosAccepted || createBookingMutation.isPending}
                  className="mt-5 flex w-full items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {createBookingMutation.isPending
                    ? 'Reserving 10-Minute Slot Hold...'
                    : `Hold Slot & Proceed to Payment (${formatMinorUsd(service.priceMinor)})`}
                </button>
              </section>
            </form>
          )}
        </div>

        {/* Right column: Server-side price summary */}
        <aside className="space-y-6">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Booking Summary
            </h2>
            <p className="mt-3 text-lg font-bold text-slate-900">{service.title}</p>
            <p className="text-sm text-slate-600">Provider: {service.provider.fullName}</p>

            <dl className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Duration</dt>
                <dd className="font-medium text-slate-900">{service.durationMinutes} min</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Escrow Price</dt>
                <dd className="text-base font-bold text-slate-900">
                  {formatMinorUsd(heldSession?.booking.priceMinor ?? service.priceMinor)}
                </dd>
              </div>
            </dl>

            {heldSession ? (
              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <p>
                  <strong className="text-slate-800">Booking Code:</strong>{' '}
                  <span className="font-mono">{heldSession.booking.bookingCode}</span>
                </p>
                <p>
                  <strong className="text-slate-800">Your Time:</strong>{' '}
                  {formatDateTimeLong(
                    heldSession.booking.startsAt,
                    heldSession.booking.customerTimezone,
                  )}
                </p>
                <p>
                  <strong className="text-slate-800">Provider Time:</strong>{' '}
                  {formatDateTimeLong(
                    heldSession.booking.startsAt,
                    heldSession.booking.providerTimezone,
                  )}
                </p>
              </div>
            ) : selectedSlot ? (
              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <p>
                  <strong className="text-slate-800">Your Time:</strong>{' '}
                  {formatDateTimeLong(selectedSlot.startsAtUtc, customerTimezone)}
                </p>
                <p>
                  <strong className="text-slate-800">Provider Time:</strong>{' '}
                  {formatDateTimeLong(selectedSlot.startsAtUtc, providerTimezone)}
                </p>
              </div>
            ) : (
              <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
                Select a date and time slot to preview dual-timezone schedule details.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
