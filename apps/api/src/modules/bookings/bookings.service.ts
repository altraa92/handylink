import { randomBytes } from 'node:crypto';
import {
  FEE_BPS_BY_PLAN,
  calculateCancellationSplit,
  createBookingSchema,
  manualProofSchema,
  rescheduleBookingSchema,
  type BookingStatus,
  type CancellationPolicy,
  type UserRole,
} from '@handylink/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, withTransaction, type Tx } from '../../db/index.js';
import {
  bookings,
  providerProfiles,
  services,
  userConsents,
  users,
} from '../../db/schema/index.js';
import { writeAuditLog, type DbExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { uploadPrivateFile } from '../../lib/s3.js';
import { computeAutoReleaseAt } from '../../lib/time.js';
import {
  postBookingCapture,
  postEscrowRelease,
  postOrphanedPaymentAutoRefund,
  postPreReleaseFullRefund,
  postPreReleasePartialRefundAndRelease,
} from '../ledger/ledger.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import {
  getPaymentProvider,
  type CheckoutResult,
  type PaymentProviderName,
} from '../payments/index.js';
import { assertSlotWithinProviderAvailability } from './slots.service.js';

export type BookingRow = typeof bookings.$inferSelect;

export interface CreateBookingHoldInput {
  serviceId: string;
  startsAtUtc: string;
  customerTimezone: string;
  tosVersion: string;
}

export interface CreateBookingHoldResult {
  booking: BookingRow;
  checkout: CheckoutResult;
}

export interface RetryPaymentResult {
  booking: BookingRow;
  checkout: CheckoutResult;
}

export interface ManualProofResult {
  booking: BookingRow;
}

export interface HandlePaymentSucceededInput {
  bookingId: string;
  externalPaymentId?: string;
  provider?: PaymentProviderName;
}

export interface HandlePaymentSucceededResult {
  booking: BookingRow;
  alreadyConfirmed: boolean;
  orphaned: boolean;
}

export interface RescheduleInput {
  startsAtUtc: string;
}

export interface CancelResult {
  booking: BookingRow;
  refundMinor: number;
}

export interface ReleaseEscrowResult {
  booking: BookingRow;
  alreadyReleased: boolean;
}

export interface BookingListItem {
  id: string;
  bookingCode: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  startsAt: Date;
  endsAt: Date;
  status: BookingStatus;
  priceMinor: number;
  currency: string;
  customerTimezone: string;
  providerTimezone: string;
  createdAt: Date;
}

const HOLD_TTL_MS = 10 * 60 * 1000;

function extractPgCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current) {
      const c = (current as { code: unknown }).code;
      if (typeof c === 'string') return c;
    }
    current = 'cause' in current ? (current as { cause: unknown }).cause : null;
  }
  return undefined;
}

function generateBookingCode(): string {
  return `HL-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function buildCheckoutUrls(bookingCode: string): { successUrl: string; cancelUrl: string } {
  const base = env.APP_URL.replace(/\/+$/, '');
  return {
    successUrl: `${base}/booking/${bookingCode}/checkout`,
    cancelUrl: `${base}/booking/${bookingCode}/canceled`,
  };
}

async function getUserEmail(executor: DbExecutor, userId: string): Promise<string | undefined> {
  const [row] = await executor
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.email;
}

async function lockBookingForUpdate(tx: Tx, bookingId: string): Promise<BookingRow> {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .for('update')
    .limit(1);
  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  return booking;
}

function assertActiveHold(booking: BookingRow): void {
  if (booking.status !== 'held') {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Booking is not in held state');
  }
  if (!booking.holdExpiresAt || booking.holdExpiresAt <= new Date()) {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Booking hold has expired');
  }
}

async function runPostCommitRefund(params: {
  booking: BookingRow;
  providerName?: PaymentProviderName;
  externalPaymentId: string | null;
  amountMinor: number;
  reason: string;
  idempotencyKey: string;
  notificationType: string;
  notificationTitle: string;
  notificationBody: string;
}): Promise<void> {
  try {
    if (params.externalPaymentId) {
      const paymentProvider = getPaymentProvider(
        params.providerName ?? params.booking.paymentProvider ?? undefined,
      );
      await paymentProvider.refundPayment({
        bookingId: params.booking.id,
        externalPaymentId: params.externalPaymentId,
        amountMinor: params.amountMinor,
        reason: params.reason,
        idempotencyKey: params.idempotencyKey,
      });
    }
    const customerEmail = await getUserEmail(db, params.booking.customerId);
    await createNotification(db, {
      userId: params.booking.customerId,
      type: params.notificationType,
      title: params.notificationTitle,
      body: params.notificationBody,
      sendEmailTo: customerEmail,
    });
  } catch (err) {
    console.error(`Post-commit refund failed for booking ${params.booking.id}:`, err);
  }
}

/**
 * Creates a 10-minute booking hold, snapshots price/fee/policy/timezones
 * server-side, records ToS consent, and creates a payment checkout session.
 */
export async function createBookingHold(
  customerId: string,
  input: CreateBookingHoldInput,
  context: { ipHash?: string; userAgent?: string } = {},
): Promise<CreateBookingHoldResult> {
  const parsed = createBookingSchema.parse(input);

  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, parsed.serviceId), eq(services.isActive, true)))
    .limit(1);

  if (!service) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found or not active');
  }

  if (service.providerId === customerId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Cannot book your own service');
  }

  const [providerUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, service.providerId), isNull(users.deletedAt)))
    .limit(1);

  if (!providerUser) {
    throw new AppError(404, 'NOT_FOUND', 'Provider not found');
  }

  const [profile] = await db
    .select()
    .from(providerProfiles)
    .where(
      and(
        eq(providerProfiles.userId, service.providerId),
        eq(providerProfiles.kycStatus, 'approved'),
      ),
    )
    .limit(1);

  if (!profile) {
    throw new AppError(404, 'NOT_FOUND', 'Provider not available for booking');
  }

  const [customerUser] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, customerId), isNull(users.deletedAt)))
    .limit(1);

  if (!customerUser) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const startsAt = new Date(parsed.startsAtUtc);
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);

  const paymentProvider = getPaymentProvider();
  const platformFeeBps = FEE_BPS_BY_PLAN[profile.planTier];
  const holdExpiresAt = new Date(Date.now() + HOLD_TTL_MS);
  const bookingCode = generateBookingCode();

  let booking: BookingRow;
  try {
    booking = await withTransaction(async (tx) => {
      await assertSlotWithinProviderAvailability(tx, {
        providerId: service.providerId,
        providerTimezone: providerUser.timezone,
        startsAt,
        endsAt,
      });

      const [inserted] = await tx
        .insert(bookings)
        .values({
          bookingCode,
          customerId,
          providerId: service.providerId,
          serviceId: service.id,
          startsAt,
          endsAt,
          status: 'held',
          holdExpiresAt,
          paymentProvider: paymentProvider.name,
          currency: service.currency,
          priceMinor: service.priceMinor,
          platformFeeBps,
          cancellationPolicySnapshot: profile.cancellationPolicyJson as CancellationPolicy,
          customerTimezone: parsed.customerTimezone,
          providerTimezone: providerUser.timezone,
        })
        .returning();

      await tx.insert(userConsents).values({
        userId: customerId,
        docType: 'tos',
        docVersion: parsed.tosVersion,
        ipHash: context.ipHash ?? null,
        userAgent: context.userAgent ?? null,
      });

      return inserted;
    });
  } catch (err) {
    if (extractPgCode(err) === '23P01') {
      throw new AppError(409, 'SLOT_ALREADY_BOOKED', 'Time slot is already booked');
    }
    throw err;
  }

  // Run external payment session creation after commit so pool/GiST locks are released immediately.
  const { successUrl, cancelUrl } = buildCheckoutUrls(booking.bookingCode);
  const checkout = await paymentProvider.createBookingCheckout({
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    serviceTitle: service.title,
    amountMinor: booking.priceMinor,
    currency: booking.currency,
    customerEmail: customerUser.email,
    successUrl,
    cancelUrl,
  });

  const [updatedBooking] = await db
    .update(bookings)
    .set({ externalPaymentId: checkout.externalPaymentId, updatedAt: new Date() })
    .where(eq(bookings.id, booking.id))
    .returning();

  return {
    booking: updatedBooking ?? { ...booking, externalPaymentId: checkout.externalPaymentId },
    checkout,
  };
}

/**
 * Creates a fresh payment checkout for an active (unexpired) held booking.
 */
export async function retryBookingPayment(
  bookingId: string,
  customerId: string,
): Promise<RetryPaymentResult> {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  if (booking.customerId !== customerId) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to retry payment for this booking');
  }
  assertActiveHold(booking);

  const [service] = await db
    .select({ title: services.title })
    .from(services)
    .where(eq(services.id, booking.serviceId))
    .limit(1);

  if (!service) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found');
  }

  const customerEmail = await getUserEmail(db, customerId);
  if (!customerEmail) {
    throw new AppError(404, 'NOT_FOUND', 'Customer not found');
  }

  const paymentProvider = getPaymentProvider(booking.paymentProvider ?? undefined);
  const { successUrl, cancelUrl } = buildCheckoutUrls(booking.bookingCode);
  const checkout = await paymentProvider.createBookingCheckout({
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    serviceTitle: service.title,
    amountMinor: booking.priceMinor,
    currency: booking.currency,
    customerEmail,
    successUrl,
    cancelUrl,
  });

  const updatedBooking = await withTransaction(async (tx) => {
    const locked = await lockBookingForUpdate(tx, bookingId);
    if (locked.customerId !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to retry payment for this booking');
    }
    assertActiveHold(locked);

    const [updated] = await tx
      .update(bookings)
      .set({ externalPaymentId: checkout.externalPaymentId, updatedAt: new Date() })
      .where(eq(bookings.id, bookingId))
      .returning();
    return updated;
  });

  return { booking: updatedBooking, checkout };
}

/**
 * Uploads manual bank-transfer proof for an active held booking and transitions
 * it to `payment_pending_review`.
 */
export async function submitManualPaymentProof(
  bookingId: string,
  customerId: string,
  input: { manualBankRef: string; fileBuffer: Buffer },
): Promise<ManualProofResult> {
  const parsed = manualProofSchema.parse({ manualBankRef: input.manualBankRef });

  const [existing] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  if (existing.customerId !== customerId) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to submit proof for this booking');
  }
  assertActiveHold(existing);

  const { key: s3Key } = await uploadPrivateFile(input.fileBuffer, `manual-proofs/${bookingId}`, {
    allowPdf: true,
  });

  try {
    const updated = await withTransaction(async (tx) => {
      const locked = await lockBookingForUpdate(tx, bookingId);
      if (locked.customerId !== customerId) {
        throw new AppError(403, 'FORBIDDEN', 'Not authorized to submit proof for this booking');
      }
      assertActiveHold(locked);

      const [row] = await tx
        .update(bookings)
        .set({
          status: 'payment_pending_review',
          manualProofS3Key: s3Key,
          manualBankRef: parsed.manualBankRef,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return row;
    });

    return { booking: updated };
  } catch (err) {
    if (extractPgCode(err) === '23505') {
      throw new AppError(409, 'DUPLICATE_RESOURCE', 'Manual bank reference has already been used');
    }
    throw err;
  }
}

/**
 * Idempotently handles payment capture from webhooks or admin manual-payment
 * approval, including orphaned payments arriving after hold expiry.
 */
export async function handlePaymentSucceeded(
  input: HandlePaymentSucceededInput,
): Promise<HandlePaymentSucceededResult> {
  const txOutcome = await withTransaction(async (tx) => {
    const booking = await lockBookingForUpdate(tx, input.bookingId);

    if (booking.status === 'confirmed') {
      return { kind: 'already_confirmed' as const, booking };
    }

    const effectiveExtId = input.externalPaymentId ?? booking.externalPaymentId;

    if (booking.status === 'expired') {
      const [updated] = await tx
        .update(bookings)
        .set({
          status: 'orphaned_payment',
          externalPaymentId: effectiveExtId,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id))
        .returning();

      await writeAuditLog(tx, {
        actorUserId: null,
        action: 'booking.orphaned_payment',
        targetType: 'booking',
        targetId: booking.id,
        metadata: { externalPaymentId: effectiveExtId, amountMinor: booking.priceMinor },
      });

      await postOrphanedPaymentAutoRefund(tx, {
        bookingId: booking.id,
        amountMinor: booking.priceMinor,
        currency: booking.currency,
      });

      return { kind: 'orphaned' as const, booking: updated, effectiveExtId };
    }

    if (booking.status === 'held' || booking.status === 'payment_pending_review') {
      const autoReleaseAt = computeAutoReleaseAt(booking.endsAt);

      const [updated] = await tx
        .update(bookings)
        .set({
          status: 'confirmed',
          autoReleaseAt,
          externalPaymentId: effectiveExtId,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id))
        .returning();

      await postBookingCapture(tx, {
        bookingId: booking.id,
        amountMinor: booking.priceMinor,
        currency: booking.currency,
      });

      const [customerEmail, providerEmail] = await Promise.all([
        getUserEmail(tx, booking.customerId),
        getUserEmail(tx, booking.providerId),
      ]);

      await createNotification(tx, {
        userId: booking.customerId,
        type: 'booking.confirmed',
        title: 'Booking Confirmed',
        body: `Your booking ${booking.bookingCode} has been confirmed.`,
        sendEmailTo: customerEmail,
      });

      await createNotification(tx, {
        userId: booking.providerId,
        type: 'booking.confirmed',
        title: 'New Booking Confirmed',
        body: `Booking ${booking.bookingCode} has been confirmed and is awaiting service.`,
        sendEmailTo: providerEmail,
      });

      return { kind: 'confirmed' as const, booking: updated };
    }

    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      `Cannot confirm payment from status: ${booking.status}`,
    );
  });

  if (txOutcome.kind === 'already_confirmed') {
    return { booking: txOutcome.booking, alreadyConfirmed: true, orphaned: false };
  }

  if (txOutcome.kind === 'orphaned') {
    await runPostCommitRefund({
      booking: txOutcome.booking,
      providerName: input.provider,
      externalPaymentId: txOutcome.effectiveExtId,
      amountMinor: txOutcome.booking.priceMinor,
      reason: 'Orphaned payment - booking expired',
      idempotencyKey: `orphan_refund:${txOutcome.booking.id}`,
      notificationType: 'booking.orphaned_refund',
      notificationTitle: 'Orphaned Payment Refunded',
      notificationBody: `Your payment for booking ${txOutcome.booking.bookingCode} was received after the hold expired and has been automatically refunded.`,
    });
    return { booking: txOutcome.booking, alreadyConfirmed: false, orphaned: true };
  }

  return { booking: txOutcome.booking, alreadyConfirmed: false, orphaned: false };
}

/**
 * Transitions a confirmed booking to `in_progress` when the provider starts the job.
 */
export async function startBookingJob(bookingId: string, providerId: string): Promise<BookingRow> {
  return withTransaction(async (tx) => {
    const booking = await lockBookingForUpdate(tx, bookingId);

    if (booking.providerId !== providerId) {
      throw new AppError(403, 'FORBIDDEN', 'Not the provider for this booking');
    }
    if (booking.status !== 'confirmed') {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Booking must be confirmed to start');
    }

    const [updated] = await tx
      .update(bookings)
      .set({ status: 'in_progress', updatedAt: new Date() })
      .where(eq(bookings.id, bookingId))
      .returning();

    return updated;
  });
}

/**
 * Reschedules a confirmed booking when within the cancellation policy's cutoff
 * and the new slot is within provider availability and unbooked.
 */
export async function rescheduleBooking(
  bookingId: string,
  customerId: string,
  input: RescheduleInput,
): Promise<BookingRow> {
  const parsed = rescheduleBookingSchema.parse(input);

  try {
    return await withTransaction(async (tx) => {
      const booking = await lockBookingForUpdate(tx, bookingId);

      if (booking.customerId !== customerId) {
        throw new AppError(403, 'FORBIDDEN', 'Not the customer for this booking');
      }
      if (booking.status !== 'confirmed') {
        throw new AppError(
          409,
          'INVALID_STATE_TRANSITION',
          'Only confirmed bookings can be rescheduled',
        );
      }

      const policy = booking.cancellationPolicySnapshot as CancellationPolicy;
      const hoursUntilStart = (booking.startsAt.getTime() - Date.now()) / 3_600_000;
      if (hoursUntilStart < policy.partialRefundHours) {
        throw new AppError(400, 'INVALID_STATE_TRANSITION', 'Reschedule cutoff passed');
      }

      const newStartsAt = new Date(parsed.startsAtUtc);
      const durationMs = booking.endsAt.getTime() - booking.startsAt.getTime();
      const newEndsAt = new Date(newStartsAt.getTime() + durationMs);

      await assertSlotWithinProviderAvailability(tx, {
        providerId: booking.providerId,
        providerTimezone: booking.providerTimezone,
        startsAt: newStartsAt,
        endsAt: newEndsAt,
      });

      const [updated] = await tx
        .update(bookings)
        .set({
          startsAt: newStartsAt,
          endsAt: newEndsAt,
          autoReleaseAt: computeAutoReleaseAt(newEndsAt),
          reminder24hSentAt: null,
          reminder1hSentAt: null,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return updated;
    });
  } catch (err) {
    if (extractPgCode(err) === '23P01') {
      throw new AppError(409, 'SLOT_ALREADY_BOOKED', 'Time slot is already booked');
    }
    throw err;
  }
}

/**
 * Cancels a booking for customer, provider, or admin with tiered refund splits
 * (customer) or 100% refund + cancellation strike (provider).
 */
export async function cancelBooking(
  bookingId: string,
  actorUserId: string,
  actorRole: UserRole,
  ipHash?: string,
): Promise<CancelResult> {
  const txOutcome = await withTransaction(async (tx) => {
    const booking = await lockBookingForUpdate(tx, bookingId);

    const isCustomer = actorRole === 'customer' && booking.customerId === actorUserId;
    const isProvider = actorRole === 'provider' && booking.providerId === actorUserId;
    const isAdmin = actorRole === 'admin';

    if (!isCustomer && !isProvider && !isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to cancel this booking');
    }

    const status = booking.status;

    if (status === 'held' || status === 'payment_pending_review') {
      const [updated] = await tx
        .update(bookings)
        .set({ status: 'canceled_by_customer', updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      await writeAuditLog(tx, {
        actorUserId,
        action: 'booking.canceled_by_customer',
        targetType: 'booking',
        targetId: bookingId,
        ipHash: ipHash ?? null,
      });

      return { booking: updated, refundMinor: 0, postCommitRefund: null };
    }

    if ((isProvider || isAdmin) && (status === 'confirmed' || status === 'in_progress')) {
      const [updated] = await tx
        .update(bookings)
        .set({ status: 'canceled_by_provider', updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      if (isProvider) {
        await tx
          .update(providerProfiles)
          .set({
            cancellationStrikes: sql`${providerProfiles.cancellationStrikes} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(providerProfiles.userId, booking.providerId));
      }

      await postPreReleaseFullRefund(tx, {
        bookingId: booking.id,
        amountMinor: booking.priceMinor,
        currency: booking.currency,
      });

      await writeAuditLog(tx, {
        actorUserId,
        action: isProvider ? 'booking.canceled_by_provider' : 'booking.canceled_by_admin',
        targetType: 'booking',
        targetId: bookingId,
        metadata: { refundMinor: booking.priceMinor, strikeIncremented: isProvider },
        ipHash: ipHash ?? null,
      });

      return {
        booking: updated,
        refundMinor: booking.priceMinor,
        postCommitRefund: {
          reason: isProvider ? 'Provider cancellation' : 'Admin cancellation',
          idempotencyKey: `prov_cancel_refund:${booking.id}`,
          notificationTitle: 'Booking Canceled - Full Refund',
          notificationBody: `Your booking ${booking.bookingCode} was canceled. A full refund has been issued.`,
        },
      };
    }

    if (isCustomer && status === 'confirmed') {
      const policy = booking.cancellationPolicySnapshot as CancellationPolicy;
      const hoursUntilStart = (booking.startsAt.getTime() - Date.now()) / 3_600_000;
      const feeBps = booking.platformFeeBps ?? FEE_BPS_BY_PLAN.free;
      const split = calculateCancellationSplit(booking.priceMinor, feeBps, policy, hoursUntilStart);

      let fundsReleasedAt: Date | null = null;

      if (split.refundMinor === booking.priceMinor) {
        await postPreReleaseFullRefund(tx, {
          bookingId: booking.id,
          amountMinor: booking.priceMinor,
          currency: booking.currency,
        });
      } else if (split.refundMinor > 0) {
        await postPreReleasePartialRefundAndRelease(tx, {
          bookingId: booking.id,
          providerId: booking.providerId,
          totalMinor: booking.priceMinor,
          refundMinor: split.refundMinor,
          feeBps,
          currency: booking.currency,
        });
        fundsReleasedAt = new Date();
      } else {
        await postEscrowRelease(tx, {
          bookingId: booking.id,
          providerId: booking.providerId,
          amountMinor: booking.priceMinor,
          feeBps,
          currency: booking.currency,
        });
        fundsReleasedAt = new Date();
      }

      const [updated] = await tx
        .update(bookings)
        .set({ status: 'canceled_by_customer', fundsReleasedAt, updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      await writeAuditLog(tx, {
        actorUserId,
        action: 'booking.canceled_by_customer',
        targetType: 'booking',
        targetId: bookingId,
        metadata: { ...split, hoursUntilStart },
        ipHash: ipHash ?? null,
      });

      const providerEmail = await getUserEmail(tx, booking.providerId);
      await createNotification(tx, {
        userId: booking.providerId,
        type: 'booking.canceled',
        title: 'Booking Canceled by Customer',
        body: `Booking ${booking.bookingCode} was canceled by the customer.`,
        sendEmailTo: providerEmail,
      });

      return {
        booking: updated,
        refundMinor: split.refundMinor,
        postCommitRefund:
          split.refundMinor > 0
            ? {
                reason: 'Customer cancellation',
                idempotencyKey: `cust_cancel_refund:${booking.id}`,
                notificationTitle: 'Booking Canceled - Refund Issued',
                notificationBody: `Your booking ${booking.bookingCode} was canceled. A refund of ${(split.refundMinor / 100).toFixed(2)} ${booking.currency} has been issued.`,
              }
            : null,
      };
    }

    throw new AppError(409, 'INVALID_STATE_TRANSITION', `Cannot cancel booking in status: ${status}`);
  });

  if (txOutcome.postCommitRefund) {
    await runPostCommitRefund({
      booking: txOutcome.booking,
      externalPaymentId: txOutcome.booking.externalPaymentId,
      amountMinor: txOutcome.refundMinor,
      reason: txOutcome.postCommitRefund.reason,
      idempotencyKey: txOutcome.postCommitRefund.idempotencyKey,
      notificationType: 'booking.refunded',
      notificationTitle: txOutcome.postCommitRefund.notificationTitle,
      notificationBody: txOutcome.postCommitRefund.notificationBody,
    });
  }

  return { booking: txOutcome.booking, refundMinor: txOutcome.refundMinor };
}

/**
 * Releases held escrow funds to the provider (customer completion confirmation
 * or system auto-release sweeper). Idempotent if already `completed`.
 */
export async function releaseEscrow(
  bookingId: string,
  actor: { type: 'customer' | 'system_auto_release'; userId?: string },
): Promise<ReleaseEscrowResult> {
  return withTransaction(async (tx) => {
    const booking = await lockBookingForUpdate(tx, bookingId);

    if (actor.type === 'customer') {
      if (!actor.userId || booking.customerId !== actor.userId) {
        throw new AppError(403, 'FORBIDDEN', 'Not the customer for this booking');
      }
    }

    if (booking.status === 'completed') {
      return { booking, alreadyReleased: true };
    }

    if (booking.status !== 'confirmed' && booking.status !== 'in_progress') {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Cannot release escrow from status: ${booking.status}`,
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(bookings)
      .set({ status: 'completed', fundsReleasedAt: now, completedAt: now, updatedAt: now })
      .where(eq(bookings.id, bookingId))
      .returning();

    await postEscrowRelease(tx, {
      bookingId: booking.id,
      providerId: booking.providerId,
      amountMinor: booking.priceMinor,
      feeBps: booking.platformFeeBps ?? FEE_BPS_BY_PLAN.free,
      currency: booking.currency,
    });

    const [customerEmail, providerEmail] = await Promise.all([
      getUserEmail(tx, booking.customerId),
      getUserEmail(tx, booking.providerId),
    ]);

    await createNotification(tx, {
      userId: booking.customerId,
      type: 'booking.completed',
      title: 'Service Completed',
      body: `Your booking ${booking.bookingCode} has been completed and payment released to the provider.`,
      sendEmailTo: customerEmail,
    });

    await createNotification(tx, {
      userId: booking.providerId,
      type: 'booking.completed',
      title: 'Payment Released',
      body: `Payment for booking ${booking.bookingCode} has been released to your account.`,
      sendEmailTo: providerEmail,
    });

    return { booking: updated, alreadyReleased: false };
  });
}

/**
 * Lists bookings visible to the authenticated user.
 */
export async function listUserBookings(userId: string, role: UserRole): Promise<BookingListItem[]> {
  const selection = {
    id: bookings.id,
    bookingCode: bookings.bookingCode,
    customerId: bookings.customerId,
    providerId: bookings.providerId,
    serviceId: bookings.serviceId,
    startsAt: bookings.startsAt,
    endsAt: bookings.endsAt,
    status: bookings.status,
    priceMinor: bookings.priceMinor,
    currency: bookings.currency,
    customerTimezone: bookings.customerTimezone,
    providerTimezone: bookings.providerTimezone,
    createdAt: bookings.createdAt,
  };

  if (role === 'admin') {
    return db.select(selection).from(bookings).orderBy(desc(bookings.createdAt));
  }

  const ownerColumn = role === 'customer' ? bookings.customerId : bookings.providerId;
  return db
    .select(selection)
    .from(bookings)
    .where(eq(ownerColumn, userId))
    .orderBy(desc(bookings.createdAt));
}

/**
 * Fetches a single booking by ID with anti-IDOR ownership enforcement.
 */
export async function getBookingById(
  bookingId: string,
  userId: string,
  role: UserRole,
): Promise<BookingRow> {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }

  if (role === 'admin') {
    return booking;
  }

  if (role === 'customer' && booking.customerId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to view this booking');
  }

  if (role === 'provider' && booking.providerId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'Not authorized to view this booking');
  }

  return booking;
}
