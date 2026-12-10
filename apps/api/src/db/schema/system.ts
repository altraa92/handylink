import { boolean, index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { createdAt, pk, tstz } from './_common.js';
import { users } from './users.js';

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: pk(),
    provider: text('provider', { enum: ['stripe', 'manual'] }).notNull(),
    externalEventId: text('external_event_id').notNull(),
    eventType: text('event_type').notNull(),
    payloadJson: jsonb('payload_json').notNull(),
    signatureVerified: boolean('signature_verified').notNull().default(false),
    status: text('status', {
      enum: ['received', 'processing', 'processed', 'failed', 'dead_lettered'],
    })
      .notNull()
      .default('received'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    lastError: text('last_error'),
    nextRetryAt: tstz('next_retry_at'),
    processedAt: tstz('processed_at'),
    createdAt: createdAt(),
  },
  (t) => [unique('webhook_events_provider_event_uniq').on(t.provider, t.externalEventId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    metadataJson: jsonb('metadata_json')
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: tstz('read_at'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)],
);

// Append-only (DB trigger).
export const auditLogs = pgTable('audit_logs', {
  id: pk(),
  actorUserId: uuid('actor_user_id').references(() => users.id),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  metadataJson: jsonb('metadata_json')
    .notNull()
    .default(sql`'{}'::jsonb`),
  ipHash: text('ip_hash'),
  createdAt: createdAt(),
});
