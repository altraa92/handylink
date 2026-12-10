import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, geographyPoint, pk, tstz, updatedAt } from './_common.js';
import { users } from './users.js';

export const providerProfiles = pgTable(
  'provider_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id),
    bio: text('bio'),
    cityLabel: text('city_label'),
    location: geographyPoint('location'),
    serviceRadiusKm: integer('service_radius_km').notNull().default(25),
    kycStatus: text('kyc_status', {
      enum: ['unsubmitted', 'pending_review', 'approved', 'rejected'],
    })
      .notNull()
      .default('unsubmitted'),
    kycMethod: text('kyc_method', { enum: ['stripe_identity', 'manual_upload'] }),
    stripeIdentitySessionId: text('stripe_identity_session_id'),
    kycDocS3Key: text('kyc_doc_s3_key'),
    kycDocPurgeAt: tstz('kyc_doc_purge_at'),
    kycReviewedBy: uuid('kyc_reviewed_by').references(() => users.id),
    kycReviewedAt: tstz('kyc_reviewed_at'),
    kycRejectionReason: text('kyc_rejection_reason'),
    stripeAccountId: text('stripe_account_id'),
    stripeChargesEnabled: boolean('stripe_charges_enabled').notNull().default(false),
    cancellationPolicyJson: jsonb('cancellation_policy_json')
      .notNull()
      .default(
        sql`'{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb`,
      ),
    cancellationStrikes: integer('cancellation_strikes').notNull().default(0),
    planTier: text('plan_tier', { enum: ['free', 'pro'] })
      .notNull()
      .default('free'),
    avgRating: numeric('avg_rating', { precision: 3, scale: 2 }).notNull().default('0'),
    reviewCount: integer('review_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('provider_profiles_location_gist').using('gist', t.location)],
);

export const providerWeeklyAvailability = pgTable(
  'provider_weekly_availability',
  {
    id: pk(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    dayOfWeek: integer('day_of_week').notNull(),
    startMinute: integer('start_minute').notNull(),
    endMinute: integer('end_minute').notNull(),
  },
  (t) => [
    check('pwa_day_of_week_check', sql`${t.dayOfWeek} BETWEEN 0 AND 6`),
    check('pwa_start_minute_check', sql`${t.startMinute} BETWEEN 0 AND 1439`),
    check('pwa_end_minute_check', sql`${t.endMinute} BETWEEN 1 AND 1440`),
    check('pwa_end_after_start', sql`${t.endMinute} > ${t.startMinute}`),
  ],
);

export const providerAvailabilityExceptions = pgTable(
  'provider_availability_exceptions',
  {
    id: pk(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    startsAt: tstz('starts_at').notNull(),
    endsAt: tstz('ends_at').notNull(),
    reason: text('reason'),
    createdAt: createdAt(),
  },
  (t) => [check('pae_ends_after_starts', sql`${t.endsAt} > ${t.startsAt}`)],
);
