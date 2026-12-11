import {
  WEBHOOK_STATUSES,
  type PaymentProviderName,
  type WebhookStatus,
} from '@handylink/shared';
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { db, withTransaction } from '../../db/index.js';
import { bookings } from '../../db/schema/bookings.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { webhookEvents } from '../../db/schema/system.js';
import { users } from '../../db/schema/users.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { enqueueWebhookProcessing } from '../../lib/queue.js';
import { handlePaymentSucceeded } from '../bookings/bookings.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getPaymentProvider, type WebhookHeaderMap } from '../payments/index.js';

export type WebhookEventRow = typeof webhookEvents.$inferSelect;

export interface IngestWebhookResult {
  received: true;
  deduplicated: boolean;
  eventId: string;
}

export interface ProcessWebhookResult {
  event: WebhookEventRow;
  alreadyProcessed: boolean;
  error?: string;
}

export interface ListWebhookEventsFilters {
  status?: WebhookStatus;
  provider?: PaymentProviderName;
  page?: number;
  limit?: number;
}

export interface ListWebhookEventsResult {
  data: WebhookEventRow[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}

export type SubscriptionWebhookEventType =
  | 'subscription.renewed'
  | 'subscription.renewal_failed'
  | 'subscription.canceled';

export interface SubscriptionWebhookContext {
  eventType: SubscriptionWebhookEventType;
  provider: PaymentProviderName;
  externalEventId: string;
  providerId?: string;
  externalSubscriptionId?: string;
  payload: Record<string, unknown>;
}

export type SubscriptionWebhookHandler = (
  ctx: SubscriptionWebhookContext,
) => Promise<void> | void;

interface WebhookPayloadContext {
  bookingId?: string;
  providerId?: string;
  externalPaymentId?: string;
  externalSubscriptionId?: string;
  identitySessionId?: string;
  rawPayload: Record<string, unknown>;
}

const RETRY_BASE_DELAY_MS = 5000;

let subscriptionWebhookHandler: SubscriptionWebhookHandler | null = null;

/**
 * Registers an optional handler for subscription webhook events so T14 can
 * wire T13 without introducing circular module dependencies.
 */
export function registerSubscriptionWebhookHandler(
  fn: SubscriptionWebhookHandler | null,
): void {
  subscriptionWebhookHandler = fn;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readId(value: unknown): string | undefined {
  return readString(value) ?? readString(asRecord(value).id);
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function extractWebhookContext(payloadJson: unknown): WebhookPayloadContext {
  const root = asRecord(payloadJson);
  const data = asRecord(root.data);
  const obj = asRecord(data.object);
  const objMetadata = asRecord(obj.metadata);
  const rootMetadata = asRecord(root.metadata);

  const bookingId =
    readId(root.bookingId) ??
    readString(objMetadata.bookingId) ??
    readId(obj.bookingId) ??
    readString(rootMetadata.bookingId);

  const providerId =
    readId(root.providerId) ??
    readString(objMetadata.providerId) ??
    readId(obj.providerId) ??
    readString(rootMetadata.providerId);

  const externalPaymentId =
    readId(root.externalPaymentId) ??
    readId(obj.payment_intent) ??
    readId(obj.paymentIntent) ??
    readId(obj.externalPaymentId) ??
    readId(obj.id);

  const externalSubscriptionId =
    readId(root.externalSubscriptionId) ??
    readId(obj.subscription) ??
    (readString(obj.object) === 'subscription' ? readId(obj.id) : undefined);

  const identitySessionId =
    readString(root.stripeIdentitySessionId) ??
    (readString(obj.object) === 'identity.verification_session' ? readId(obj.id) : undefined) ??
    readString(root.sessionId) ??
    readString(obj.sessionId);

  return {
    bookingId,
    providerId,
    externalPaymentId,
    externalSubscriptionId,
    identitySessionId,
    rawPayload: root,
  };
}

async function resolveBookingId(ctx: WebhookPayloadContext): Promise<string | undefined> {
  if (ctx.bookingId) {
    return ctx.bookingId;
  }
  if (!ctx.externalPaymentId) {
    return undefined;
  }
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(eq(bookings.externalPaymentId, ctx.externalPaymentId))
    .limit(1);
  return row?.id;
}

async function handlePaymentFailedWebhook(ctx: WebhookPayloadContext): Promise<void> {
  const bookingId = await resolveBookingId(ctx);
  if (!bookingId) {
    return;
  }

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!booking) {
    return;
  }

  const [customer] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, booking.customerId))
    .limit(1);

  await createNotification(db, {
    userId: booking.customerId,
    type: 'booking.payment_failed',
    title: 'Payment Failed',
    body: `Payment for booking ${booking.bookingCode} failed. Your hold remains active until expiration so you can retry payment.`,
    metadata: { bookingId: booking.id, bookingCode: booking.bookingCode },
    sendEmailTo: customer?.email,
  });
}

async function handleKycVerifiedWebhook(ctx: WebhookPayloadContext): Promise<void> {
  await withTransaction(async (tx) => {
    const condition = ctx.providerId
      ? eq(providerProfiles.userId, ctx.providerId)
      : ctx.identitySessionId
        ? eq(providerProfiles.stripeIdentitySessionId, ctx.identitySessionId)
        : undefined;

    if (!condition) {
      return;
    }

    const [profile] = await tx
      .select()
      .from(providerProfiles)
      .where(condition)
      .for('update')
      .limit(1);

    if (!profile) {
      return;
    }

    if (profile.kycStatus === 'unsubmitted') {
      await tx
        .update(providerProfiles)
        .set({
          kycStatus: 'pending_review',
          kycMethod: profile.kycMethod ?? 'stripe_identity',
          updatedAt: new Date(),
        })
        .where(eq(providerProfiles.userId, profile.userId));
    }

    const [providerUser] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, profile.userId))
      .limit(1);

    await createNotification(tx, {
      userId: profile.userId,
      type: 'kyc.identity_verified',
      title: 'Identity Check Passed',
      body: 'Your identity verification check passed and is awaiting admin approval.',
      metadata: {
        providerId: profile.userId,
        kycStatus: profile.kycStatus === 'unsubmitted' ? 'pending_review' : profile.kycStatus,
      },
      sendEmailTo: providerUser?.email,
    });
  });
}

async function dispatchWebhookEvent(row: WebhookEventRow): Promise<void> {
  const ctx = extractWebhookContext(row.payloadJson);

  switch (row.eventType) {
    case 'payment.succeeded': {
      const bookingId = await resolveBookingId(ctx);
      if (!bookingId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Missing bookingId in payment.succeeded webhook');
      }
      await handlePaymentSucceeded({
        bookingId,
        externalPaymentId: ctx.externalPaymentId,
        provider: row.provider,
      });
      return;
    }

    case 'payment.failed': {
      await handlePaymentFailedWebhook(ctx);
      return;
    }

    case 'kyc.verified': {
      await handleKycVerifiedWebhook(ctx);
      return;
    }

    case 'subscription.renewed':
    case 'subscription.renewal_failed':
    case 'subscription.canceled': {
      if (subscriptionWebhookHandler) {
        await subscriptionWebhookHandler({
          eventType: row.eventType,
          provider: row.provider,
          externalEventId: row.externalEventId,
          providerId: ctx.providerId,
          externalSubscriptionId: ctx.externalSubscriptionId,
          payload: ctx.rawPayload,
        });
      }
      return;
    }

    default:
      return;
  }
}

/**
 * Verifies raw-body HMAC signature, deduplicates on `(provider, external_event_id)`,
 * persists the webhook event, and enqueues newly received events for processing.
 */
export async function ingestWebhook(
  provider: PaymentProviderName,
  rawBody: Buffer,
  headers: WebhookHeaderMap,
): Promise<IngestWebhookResult> {
  const verified = getPaymentProvider(provider).verifyWebhookSignature(rawBody, headers);

  const [inserted] = await db
    .insert(webhookEvents)
    .values({
      provider,
      externalEventId: verified.externalEventId,
      eventType: verified.eventType,
      payloadJson: verified.payload,
      signatureVerified: true,
      status: 'received',
    })
    .onConflictDoNothing({
      target: [webhookEvents.provider, webhookEvents.externalEventId],
    })
    .returning({ id: webhookEvents.id });

  if (!inserted) {
    const [existing] = await db
      .select({ id: webhookEvents.id })
      .from(webhookEvents)
      .where(
        and(
          eq(webhookEvents.provider, provider),
          eq(webhookEvents.externalEventId, verified.externalEventId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to load deduplicated webhook event');
    }

    return {
      received: true,
      deduplicated: true,
      eventId: existing.id,
    };
  }

  try {
    await enqueueWebhookProcessing(inserted.id);
  } catch (err) {
    console.error(`Failed to enqueue webhook event ${inserted.id}:`, err);
  }

  return {
    received: true,
    deduplicated: false,
    eventId: inserted.id,
  };
}

/**
 * Idempotently processes a persisted webhook event with row-level locking,
 * exponential backoff on transient failures, and dead-lettering at max attempts.
 */
export async function processWebhookEvent(
  webhookEventId: string,
  opts?: { simulateError?: Error },
): Promise<ProcessWebhookResult> {
  const claimed = await withTransaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.id, webhookEventId))
      .for('update')
      .limit(1);

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Webhook event not found');
    }

    if (row.status === 'processed') {
      return { alreadyProcessed: true as const, row };
    }

    const nextAttempts = row.attempts + 1;
    const [processingRow] = await tx
      .update(webhookEvents)
      .set({
        status: 'processing',
        attempts: nextAttempts,
      })
      .where(eq(webhookEvents.id, row.id))
      .returning();

    return {
      alreadyProcessed: false as const,
      nextAttempts,
      row: processingRow ?? { ...row, status: 'processing' as const, attempts: nextAttempts },
    };
  });

  if (claimed.alreadyProcessed) {
    return { event: claimed.row, alreadyProcessed: true };
  }

  try {
    if (opts?.simulateError) {
      throw opts.simulateError;
    }

    await dispatchWebhookEvent(claimed.row);

    const [processedRow] = await db
      .update(webhookEvents)
      .set({
        status: 'processed',
        processedAt: new Date(),
        lastError: null,
        nextRetryAt: null,
      })
      .where(eq(webhookEvents.id, claimed.row.id))
      .returning();

    return {
      event: processedRow ?? { ...claimed.row, status: 'processed', lastError: null, nextRetryAt: null },
      alreadyProcessed: false,
    };
  } catch (err) {
    const message = toErrorMessage(err);
    const nextAttempts = claimed.nextAttempts;
    const maxAttempts = claimed.row.maxAttempts ?? 5;
    const isDeadLettered = nextAttempts >= maxAttempts;
    const nextRetryAt = isDeadLettered
      ? null
      : new Date(Date.now() + RETRY_BASE_DELAY_MS * 2 ** (nextAttempts - 1));
    const nextStatus = isDeadLettered ? 'dead_lettered' : 'failed';

    const [failedRow] = await db
      .update(webhookEvents)
      .set({
        status: nextStatus,
        lastError: message,
        nextRetryAt,
      })
      .where(eq(webhookEvents.id, claimed.row.id))
      .returning();

    return {
      event: failedRow ?? {
        ...claimed.row,
        status: nextStatus,
        lastError: message,
        nextRetryAt,
      },
      alreadyProcessed: false,
      error: message,
    };
  }
}

/**
 * Admin action: resets a webhook event to `received` with `attempts = 0`,
 * appends a `webhook.replayed` audit entry, and re-processes it immediately.
 */
export async function replayWebhookEvent(
  webhookEventId: string,
  adminUserId: string,
  ipHash?: string,
): Promise<ProcessWebhookResult> {
  await withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.id, webhookEventId))
      .for('update')
      .limit(1);

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Webhook event not found');
    }

    await tx
      .update(webhookEvents)
      .set({
        status: 'received',
        attempts: 0,
        lastError: null,
        nextRetryAt: null,
        processedAt: null,
      })
      .where(eq(webhookEvents.id, webhookEventId));

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: 'webhook.replayed',
      targetType: 'webhook_event',
      targetId: webhookEventId,
      metadata: {
        provider: existing.provider,
        externalEventId: existing.externalEventId,
        previousStatus: existing.status,
        previousAttempts: existing.attempts,
      },
      ipHash: ipHash ?? null,
    });
  });

  return processWebhookEvent(webhookEventId);
}

/**
 * Lists persisted webhook events with optional status/provider filters,
 * paginated and ordered newest first.
 */
export async function listWebhookEvents(
  filters: ListWebhookEventsFilters = {},
): Promise<ListWebhookEventsResult> {
  const page = Math.max(1, Math.trunc(filters.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.trunc(filters.limit ?? 20)));

  const conditions: SQL[] = [];
  if (filters.status && WEBHOOK_STATUSES.includes(filters.status)) {
    conditions.push(eq(webhookEvents.status, filters.status));
  }
  if (filters.provider === 'stripe' || filters.provider === 'manual') {
    conditions.push(eq(webhookEvents.provider, filters.provider));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(webhookEvents)
    .where(where);

  const data = await db
    .select()
    .from(webhookEvents)
    .where(where)
    .orderBy(desc(webhookEvents.createdAt), desc(webhookEvents.id))
    .limit(limit)
    .offset((page - 1) * limit);

  return {
    data,
    meta: {
      page,
      limit,
      total: countRow?.count ?? 0,
    },
  };
}
