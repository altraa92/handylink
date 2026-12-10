import { sql } from 'drizzle-orm';
import { char, check, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, money, pk, tstz, updatedAt } from './_common.js';
import { services } from './services.js';
import { users } from './users.js';

export const BOOKING_STATUSES = [
  'held',
  'payment_pending_review',
  'confirmed',
  'in_progress',
  'completed',
  'canceled_by_customer',
  'canceled_by_provider',
  'expired',
  'disputed',
  'orphaned_payment',
] as const;

// NOTE: the `bookings_no_overlap` EXCLUDE USING gist constraint is created in raw SQL
// (see migrations/0001_*.sql) because Drizzle cannot express exclusion constraints.
export const bookings = pgTable(
  'bookings',
  {
    id: pk(),
    bookingCode: text('booking_code').notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    startsAt: tstz('starts_at').notNull(),
    endsAt: tstz('ends_at').notNull(),
    status: text('status', { enum: BOOKING_STATUSES }).notNull(),
    holdExpiresAt: tstz('hold_expires_at'),
    autoReleaseAt: tstz('auto_release_at'),
    fundsReleasedAt: tstz('funds_released_at'),
    completedAt: tstz('completed_at'),
    reminder24hSentAt: tstz('reminder_24h_sent_at'),
    reminder1hSentAt: tstz('reminder_1h_sent_at'),
    paymentProvider: text('payment_provider', { enum: ['stripe', 'manual'] }),
    externalPaymentId: text('external_payment_id'),
    manualProofS3Key: text('manual_proof_s3_key'),
    manualBankRef: text('manual_bank_ref').unique(),
    manualRejectionReason: text('manual_rejection_reason'),
    currency: char('currency', { length: 3 }).notNull().default('USD'),
    priceMinor: money('price_minor').notNull(),
    platformFeeBps: integer('platform_fee_bps'),
    cancellationPolicySnapshot: jsonb('cancellation_policy_snapshot').notNull(),
    customerTimezone: text('customer_timezone').notNull(),
    providerTimezone: text('provider_timezone').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('bookings_ends_after_starts', sql`${t.endsAt} > ${t.startsAt}`),
    check('bookings_price_positive', sql`${t.priceMinor} > 0`),
    index('bookings_provider_starts_idx').on(t.providerId, t.startsAt),
    index('bookings_customer_idx').on(t.customerId),
    index('bookings_status_idx').on(t.status),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: pk(),
    bookingId: uuid('booking_id')
      .notNull()
      .unique()
      .references(() => bookings.id),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    rating: integer('rating').notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (t) => [check('reviews_rating_range', sql`${t.rating} BETWEEN 1 AND 5`)],
);
