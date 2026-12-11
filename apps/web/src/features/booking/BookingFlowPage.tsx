import { formatMinorUsd } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { ApiClientError } from '../../api/client';
import {
  CategoryIcon,
  EscrowShieldSvg,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconLock,
} from '../../components/BrandSvg';
import { EmptyState, ErrorState, LoadingSkeleton, CountdownBanner } from '../../components/States';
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

function StepHeading({ number, title, detail }: { number: string; title: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="hl-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pine text-[11px] font-bold text-white">
        {number}
      </span>
      <div>
        <h2 className="text-[15px] font-bold text-ink">{title}</h2>
        {detail ? <p className="mt-0.5 text-xs leading-5 text-ink-muted">{detail}</p> : null}
      </div>
    </div>
  );
}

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
  const [holdExpired, setHoldExpired] = useState(false);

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
      setHoldExpired(false);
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
    setHoldExpired(false);
    void slotsQuery.refetch();
  };

  if (serviceQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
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
        <Link to="/" className="hl-btn-secondary mt-5">
          <IconArrowLeft /> Back to Discovery
        </Link>
      </div>
    );
  }

  const scheduleStart = heldSession?.booking.startsAt ?? selectedSlot?.startsAtUtc;
  const scheduleCustomerZone = heldSession?.booking.customerTimezone ?? customerTimezone;
  const scheduleProviderZone = heldSession?.booking.providerTimezone ?? providerTimezone;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-xs text-ink-muted">
        <Link to="/" className="inline-flex items-center gap-1.5 font-semibold hover:text-pine">
          <IconArrowLeft className="h-3.5 w-3.5" /> Services
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={`/services/${service.id}`} className="truncate hover:text-pine">
          {service.title}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-semibold text-ink-secondary">Secure checkout</span>
      </nav>

      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hl-eyebrow text-copper">Reserve with confidence</p>
          <h1 className="mt-1.5 text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink sm:text-[34px]">
            Book <span className="font-serif font-normal italic">{service.title}</span>
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            {service.provider.fullName} · {service.durationMinutes} minutes · Your payment stays protected until the job is done.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-trust-line bg-trust-soft px-3 py-1.5 text-xs font-semibold text-trust">
          <IconLock className="h-3.5 w-3.5" /> Upfront escrow protected
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          {heldSession ? (
            <HeldCheckoutSection
              booking={heldSession.booking}
              checkout={heldSession.checkout}
              onBookingUpdated={handleBookingUpdated}
              onPickNewSlot={handlePickNewSlot}
              rebookTo={`/services/${service.id}/book`}
              showCountdown={false}
              externalHoldExpired={holdExpired}
            />
          ) : (
            <form onSubmit={handleCreateHold} className="space-y-4">
              <section className="hl-card p-5 sm:p-6">
                <StepHeading
                  number="01"
                  title="Choose a date & timezone"
                  detail="We show every opening in your time and the provider’s local time."
                />
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="booking-date" className="mb-1.5 block text-xs font-bold text-ink-secondary">
                      Appointment date
                    </label>
                    <input
                      id="booking-date"
                      type="date"
                      required
                      min={todayInZone}
                      value={selectedDate}
                      onChange={(e) => handleDateChange(e.target.value)}
                      className="hl-input hl-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="booking-timezone" className="mb-1.5 block text-xs font-bold text-ink-secondary">
                      Your IANA timezone
                    </label>
                    <select
                      id="booking-timezone"
                      value={customerTimezone}
                      onChange={(e) => handleTimezoneChange(e.target.value)}
                      className="hl-input hl-select"
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <section className="hl-card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <StepHeading number="02" title="Select an available time" detail="All times are live availability." />
                  {slotsData ? (
                    <span className="rounded-lg bg-linen px-2.5 py-1.5 text-[11px] text-ink-muted">
                      Provider zone · <strong className="hl-num font-semibold text-ink-secondary">{providerTimezone}</strong>
                    </span>
                  ) : null}
                </div>

                <div className="mt-5">
                  {slotsQuery.isLoading ? (
                    <LoadingSkeleton rows={3} />
                  ) : slotsQuery.isError ? (
                    <ErrorState
                      title="Could not load time slots"
                      message={slotsQuery.error?.message ?? 'Unable to fetch available slots for this date.'}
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
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                            className={`group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition ${
                              isSelected
                                ? 'border-pine bg-pine text-white shadow-card'
                                : 'border-line bg-surface text-ink hover:border-pine hover:shadow-card'
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="hl-num block text-[13px] font-bold">{customerTime}</span>
                              <span className={`mt-1 block truncate text-[11px] ${isSelected ? 'text-white/65' : 'text-ink-muted'}`}>
                                Provider · <span className="hl-num">{providerTime}</span>
                              </span>
                            </span>
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              isSelected ? 'border-white/30 bg-white/15 text-white' : 'border-line text-transparent group-hover:border-pine-mist'
                            }`}>
                              <IconCheck className="h-3 w-3" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              <section className="hl-card p-5 sm:p-6">
                <StepHeading number="03" title="Confirm terms & hold your slot" detail="Your 10-minute reservation begins when the hold is created." />

                {submitError ? (
                  <div role="alert" className="mt-4 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
                    {submitError}
                  </div>
                ) : null}

                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl bg-linen/60 p-3.5 text-xs leading-5 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={tosAccepted}
                    onChange={(e) => setTosAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-pine"
                  />
                  <span>
                    I agree to the{' '}
                    <Link to="/legal/terms" target="_blank" rel="noopener noreferrer" className="font-bold text-pine underline decoration-line-strong underline-offset-2 hover:decoration-pine">
                      HandyLink Terms of Service
                    </Link>{' '}
                    (version <span className="hl-num text-[11px]">{TOS_VERSION}</span>) and the upfront escrow cancellation policy.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={!selectedSlot || !tosAccepted || createBookingMutation.isPending}
                  className="hl-btn-primary mt-4 w-full py-3"
                >
                  <IconLock className="h-4 w-4" />
                  {createBookingMutation.isPending
                    ? 'Reserving 10-Minute Slot Hold...'
                    : `Hold Slot & Proceed to Payment · ${formatMinorUsd(service.priceMinor)}`}
                  {!createBookingMutation.isPending ? <IconArrowRight className="h-4 w-4" /> : null}
                </button>
              </section>
            </form>
          )}
        </div>

        <aside className="min-w-0 lg:col-span-5">
          <div className="sticky top-20 space-y-3">
            <div className="hl-card overflow-hidden">
              <div className="hl-blueprint-dark relative p-5 text-white">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-[#efb296]">
                      <CategoryIcon category={service.category} className="h-6 w-6" />
                    </span>
                    <div className="min-w-0">
                      <p className="hl-eyebrow text-white/50">Order & escrow receipt</p>
                      <h2 className="mt-1 truncate text-sm font-bold text-white">{service.title}</h2>
                      <p className="mt-0.5 truncate text-xs text-white/60">with {service.provider.fullName}</p>
                    </div>
                  </div>
                  <EscrowShieldSvg className="h-14 w-12 shrink-0" />
                </div>
              </div>

              <div className="p-5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="hl-eyebrow text-ink-muted">Escrow total</p>
                    <p className="hl-num mt-1 text-[30px] leading-none font-bold tracking-[-0.05em] text-ink">
                      {formatMinorUsd(heldSession?.booking.priceMinor ?? service.priceMinor)}
                    </p>
                  </div>
                  <div className="text-right text-xs text-ink-muted">
                    <p className="hl-num font-semibold text-ink-secondary">{service.durationMinutes} min</p>
                    <p className="mt-1">{heldSession?.booking.currency ?? service.currency}</p>
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-trust-line bg-trust-soft px-3.5 py-3 text-xs leading-5 text-trust">
                  <IconLock className="mt-0.5 h-4 w-4 shrink-0" />
                  <p><strong className="font-bold">Protected by HandyLink.</strong> Funds release only after you confirm completion.</p>
                </div>

                {heldSession?.booking.status === 'held' && heldSession.booking.holdExpiresAt ? (
                  <CountdownBanner
                    expiresAt={heldSession.booking.holdExpiresAt}
                    onExpire={() => setHoldExpired(true)}
                    label="10-minute slot hold"
                    expiredMessage="This slot hold has expired (00:00). Please choose another time."
                    className="mt-3"
                  />
                ) : null}

                <dl className="mt-5 space-y-3 border-t border-line pt-4 text-xs">
                  {heldSession ? (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">Booking code</dt>
                      <dd className="hl-num font-bold text-ink">{heldSession.booking.bookingCode}</dd>
                    </div>
                  ) : null}
                  <div className="flex items-start justify-between gap-4">
                    <dt className="flex shrink-0 items-center gap-1.5 text-ink-muted"><IconClock className="h-3.5 w-3.5" /> Your time</dt>
                    <dd className="text-right leading-5 font-semibold text-ink-secondary">
                      {scheduleStart ? formatDateTimeLong(scheduleStart, scheduleCustomerZone) : 'Select an available slot'}
                    </dd>
                  </div>
                  {scheduleStart ? (
                    <div className="flex items-start justify-between gap-4">
                      <dt className="shrink-0 text-ink-muted">Provider local</dt>
                      <dd className="text-right text-[11px] leading-5 text-ink-muted">
                        {formatDateTimeLong(scheduleStart, scheduleProviderZone)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </div>
            <p className="px-2 text-center text-[11px] leading-5 text-ink-muted">
              Server-verified pricing · Dual-timezone scheduling · No hidden checkout fees
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
