import { ACTIVE_SLOT_BOOKING_STATUSES } from '@handylink/shared';
import { and, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import { DateTime } from 'luxon';
import { db } from '../../db/index.js';
import { bookings } from '../../db/schema/bookings.js';
import {
  providerAvailabilityExceptions,
  providerProfiles,
  providerWeeklyAvailability,
  services,
  users,
} from '../../db/schema/index.js';
import type { DbExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import {
  type UtcInterval,
  assertValidTimezone,
  expandWeeklyAvailabilityToUtcIntervals,
  generateBookableSlots,
  subtractBlockedIntervals,
} from '../../lib/time.js';

export interface GetAvailableSlotsInput {
  providerId: string;
  serviceId: string;
  date: string; // YYYY-MM-DD
  customerTimezone: string;
}

export interface SlotItem {
  startsAtUtc: string;
  endsAtUtc: string;
  customerLocalStart: string;
  providerLocalStart: string;
}

export interface SlotResult {
  providerId: string;
  serviceId: string;
  providerTimezone: string;
  customerTimezone: string;
  durationMinutes: number;
  slots: SlotItem[];
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SLOT_STEP_MINUTES = 30;
const AVAILABILITY_PAD_MS = 24 * 60 * 60 * 1000;

function parseCustomerDayWindow(
  date: string,
  customerTimezone: string,
): { dayStartUtc: Date; dayEndUtc: Date } {
  if (!DATE_ONLY_REGEX.test(date)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'date must be in YYYY-MM-DD format');
  }

  const dayStartCustomer = DateTime.fromISO(date, { zone: customerTimezone }).startOf('day');
  if (!dayStartCustomer.isValid || dayStartCustomer.toISODate() !== date) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid date or timezone');
  }

  const dayEndCustomer = dayStartCustomer.plus({ days: 1 }).startOf('day');
  return {
    dayStartUtc: dayStartCustomer.toUTC().toJSDate(),
    dayEndUtc: dayEndCustomer.toUTC().toJSDate(),
  };
}

function toUtcIso(dt: DateTime): string {
  return dt.toUTC().toISO() ?? dt.toISO()!;
}

/**
 * Returns bookable UTC slots for a provider's active service on a given date
 * in the customer's IANA timezone, accounting for weekly hours, blackout
 * exceptions, and active bookings.
 */
export async function getAvailableSlots(input: GetAvailableSlotsInput): Promise<SlotResult> {
  const { providerId, serviceId, date, customerTimezone } = input;

  assertValidTimezone(customerTimezone);
  const { dayStartUtc, dayEndUtc } = parseCustomerDayWindow(date, customerTimezone);

  const [providerUser] = await db
    .select({ id: users.id, timezone: users.timezone })
    .from(users)
    .where(and(eq(users.id, providerId), isNull(users.deletedAt)))
    .limit(1);

  if (!providerUser) {
    throw new AppError(404, 'NOT_FOUND', 'Provider not found');
  }

  const [profile] = await db
    .select({ userId: providerProfiles.userId })
    .from(providerProfiles)
    .where(eq(providerProfiles.userId, providerId))
    .limit(1);

  if (!profile) {
    throw new AppError(404, 'NOT_FOUND', 'Provider profile not found');
  }

  const [service] = await db
    .select({ id: services.id, durationMinutes: services.durationMinutes })
    .from(services)
    .where(
      and(
        eq(services.id, serviceId),
        eq(services.providerId, providerId),
        eq(services.isActive, true),
      ),
    )
    .limit(1);

  if (!service) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found or not active');
  }

  const providerTimezone = providerUser.timezone;
  assertValidTimezone(providerTimezone);

  // Extend the query window by durationMinutes so slots starting near midnight
  // in the customer's timezone that cross into the next local day still fit.
  const extendedEndUtc = new Date(dayEndUtc.getTime() + service.durationMinutes * 60_000);

  const weeklyRules = await db
    .select({
      dayOfWeek: providerWeeklyAvailability.dayOfWeek,
      startMinute: providerWeeklyAvailability.startMinute,
      endMinute: providerWeeklyAvailability.endMinute,
    })
    .from(providerWeeklyAvailability)
    .where(eq(providerWeeklyAvailability.providerId, providerId));

  const availableIntervals = expandWeeklyAvailabilityToUtcIntervals(
    weeklyRules,
    providerTimezone,
    dayStartUtc,
    extendedEndUtc,
  );

  const exceptions = await db
    .select({
      startsAt: providerAvailabilityExceptions.startsAt,
      endsAt: providerAvailabilityExceptions.endsAt,
    })
    .from(providerAvailabilityExceptions)
    .where(
      and(
        eq(providerAvailabilityExceptions.providerId, providerId),
        lt(providerAvailabilityExceptions.startsAt, extendedEndUtc),
        gt(providerAvailabilityExceptions.endsAt, dayStartUtc),
      ),
    );

  const activeBookings = await db
    .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt })
    .from(bookings)
    .where(
      and(
        eq(bookings.providerId, providerId),
        inArray(bookings.status, [...ACTIVE_SLOT_BOOKING_STATUSES]),
        lt(bookings.startsAt, extendedEndUtc),
        gt(bookings.endsAt, dayStartUtc),
      ),
    );

  const blockedIntervals: UtcInterval[] = [
    ...exceptions.map((e) => ({ startMs: e.startsAt.getTime(), endMs: e.endsAt.getTime() })),
    ...activeBookings.map((b) => ({ startMs: b.startsAt.getTime(), endMs: b.endsAt.getTime() })),
  ];

  const freeIntervals = subtractBlockedIntervals(availableIntervals, blockedIntervals);
  const rawSlots = generateBookableSlots(
    freeIntervals,
    service.durationMinutes,
    SLOT_STEP_MINUTES,
  );

  const dayStartMs = dayStartUtc.getTime();
  const dayEndMs = dayEndUtc.getTime();
  const slots: SlotItem[] = [];

  for (const slot of rawSlots) {
    const startMs = Date.parse(slot.startsAtUtc);
    if (startMs < dayStartMs || startMs >= dayEndMs) continue;

    const startsUtc = DateTime.fromISO(slot.startsAtUtc, { zone: 'utc' });
    const endsUtc = DateTime.fromISO(slot.endsAtUtc, { zone: 'utc' });
    slots.push({
      startsAtUtc: toUtcIso(startsUtc),
      endsAtUtc: toUtcIso(endsUtc),
      customerLocalStart: startsUtc.setZone(customerTimezone).toISO()!,
      providerLocalStart: startsUtc.setZone(providerTimezone).toISO()!,
    });
  }

  return {
    providerId,
    serviceId,
    providerTimezone,
    customerTimezone,
    durationMinutes: service.durationMinutes,
    slots,
  };
}

/**
 * Verifies that [startsAt, endsAt] falls completely inside a provider's weekly
 * availability (in providerTimezone) and does not overlap any blackout exception.
 */
export async function assertSlotWithinProviderAvailability(
  executor: DbExecutor,
  input: { providerId: string; providerTimezone: string; startsAt: Date; endsAt: Date },
): Promise<void> {
  const { providerId, providerTimezone, startsAt, endsAt } = input;

  assertValidTimezone(providerTimezone);

  const slotStartMs = startsAt.getTime();
  const slotEndMs = endsAt.getTime();
  if (!Number.isFinite(slotStartMs) || !Number.isFinite(slotEndMs) || slotEndMs <= slotStartMs) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid booking slot time range');
  }

  const windowStart = new Date(slotStartMs - AVAILABILITY_PAD_MS);
  const windowEnd = new Date(slotEndMs + AVAILABILITY_PAD_MS);

  const weeklyRules = await executor
    .select({
      dayOfWeek: providerWeeklyAvailability.dayOfWeek,
      startMinute: providerWeeklyAvailability.startMinute,
      endMinute: providerWeeklyAvailability.endMinute,
    })
    .from(providerWeeklyAvailability)
    .where(eq(providerWeeklyAvailability.providerId, providerId));

  const availableIntervals = expandWeeklyAvailabilityToUtcIntervals(
    weeklyRules,
    providerTimezone,
    windowStart,
    windowEnd,
  );

  const covered = availableIntervals.some(
    (interval) => interval.startMs <= slotStartMs && interval.endMs >= slotEndMs,
  );
  if (!covered) {
    throw new AppError(400, 'SLOT_UNAVAILABLE', 'Slot is outside provider availability');
  }

  const overlappingExceptions = await executor
    .select({ id: providerAvailabilityExceptions.id })
    .from(providerAvailabilityExceptions)
    .where(
      and(
        eq(providerAvailabilityExceptions.providerId, providerId),
        lt(providerAvailabilityExceptions.startsAt, endsAt),
        gt(providerAvailabilityExceptions.endsAt, startsAt),
      ),
    )
    .limit(1);

  if (overlappingExceptions.length > 0) {
    throw new AppError(400, 'SLOT_UNAVAILABLE', 'Slot overlaps a provider blackout period');
  }
}
