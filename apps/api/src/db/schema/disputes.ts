import { boolean, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { bookings } from './bookings.js';
import { createdAt, money, pk, tstz } from './_common.js';
import { users } from './users.js';

export const disputes = pgTable('disputes', {
  id: pk(),
  bookingId: uuid('booking_id')
    .notNull()
    .unique()
    .references(() => bookings.id),
  openedByUserId: uuid('opened_by_user_id')
    .notNull()
    .references(() => users.id),
  openedAfterRelease: boolean('opened_after_release').notNull().default(false),
  reason: text('reason').notNull(),
  status: text('status', { enum: ['open', 'under_review', 'resolved'] })
    .notNull()
    .default('open'),
  resolution: text('resolution', { enum: ['full_refund', 'release_to_provider', 'split'] }),
  refundAmountMinor: money('refund_amount_minor'),
  releaseAmountMinor: money('release_amount_minor'),
  resolvedByAdminId: uuid('resolved_by_admin_id').references(() => users.id),
  resolutionNotes: text('resolution_notes'),
  createdAt: createdAt(),
  resolvedAt: tstz('resolved_at'),
});

export const disputeEvidence = pgTable('dispute_evidence', {
  id: pk(),
  disputeId: uuid('dispute_id')
    .notNull()
    .references(() => disputes.id),
  uploadedByUserId: uuid('uploaded_by_user_id')
    .notNull()
    .references(() => users.id),
  fileS3Key: text('file_s3_key').notNull(),
  mimeType: text('mime_type').notNull(),
  description: text('description'),
  createdAt: createdAt(),
});
