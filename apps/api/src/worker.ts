import { and, eq, gt, inArray, isNotNull, isNull, lte, lt, sql } from 'drizzle-orm';
import { Worker } from 'bullmq';
import { bookings, providerProfiles, users, webhookEvents } from './db/schema/index.js';
import { closeDb, db, withTransaction } from './db/index.js';
import { writeAuditLog } from './lib/audit.js';
import {
  closeQueues,
  enqueueWebhookProcessing,
  getRedisConnectionOptions,
  getSweeperQueue,
  QUEUE_NAMES,
} from './lib/queue.js';
import { deletePrivateObject } from './lib/s3.js';
import { handleSubscriptionWebhookEvent } from './modules/admin/index.js';
import { releaseEscrow } from './modules/bookings/bookings.service.js';
import { createNotification } from './modules/notifications/notifications.service.js';
import { getPaymentProvider } from './modules/payments/factory.js';
import { sweepSubscriptions, type SweepSubscriptionsResult } from './modules/subscriptions/index.js';
import { registerSubscriptionWebhookHandler } from './modules/webhooks/index.js';
import { processWebhookEvent } from './modules/webhooks/webhooks.service.js';

// Keep subscription webhook semantics identical to the API process.
registerSubscriptionWebhookHandler(handleSubscriptionWebhookEvent);

/** Overdue `held` bookings become `expired` and their remote checkout is expired post-commit. */
export async function sweepExpiredHolds(): Promise<string[]> {
  const candidates = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, 'held'), lte(bookings.holdExpiresAt, sql`NOW()`)));

  const expiredIds: string[] = [];
  for (const candidate of candidates) {
    const expired = await withTransaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.id, candidate.id),
            eq(bookings.status, 'held'),
            isNotNull(bookings.holdExpiresAt),
            lte(bookings.holdExpiresAt, sql`NOW()`),
          ),
        )
        .limit(1)
        .for('update');
      if (!locked) return null;

      await tx
        .update(bookings)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(eq(bookings.id, locked.id));
      return locked;
    });

    if (!expired) continue;
    expiredIds.push(expired.id);

    if (expired.externalPaymentId && expired.paymentProvider) {
      try {
        await getPaymentProvider(expired.paymentProvider).expireCheckoutSession(
          expired.externalPaymentId,
        );
      } catch {
        // A remote expiry failure must not roll back the local state transition.
      }
    }
  }
  return expiredIds;
}

/** Escrow auto-release for confirmed/in_progress bookings past `auto_release_at`. */
export async function sweepAutoReleases(): Promise<string[]> {
  const candidates = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        inArray(bookings.status, ['confirmed', 'in_progress']),
        lte(bookings.autoReleaseAt, sql`NOW()`),
      ),
    );

  const releasedIds: string[] = [];
  for (const candidate of candidates) {
    const result = await releaseEscrow(candidate.id, { type: 'system_auto_release' });
    if (!result.alreadyReleased) releasedIds.push(candidate.id);
  }
  return releasedIds;
}

type ReminderKind = '24h' | '1h';

function reminderCondition(kind: ReminderKind, id?: string) {
  const sentAtColumn = kind === '24h' ? bookings.reminder24hSentAt : bookings.reminder1hSentAt;
  const upperBound =
    kind === '24h' ? sql`NOW() + INTERVAL '24 hours'` : sql`NOW() + INTERVAL '1 hour'`;
  const conditions = [
    eq(bookings.status, 'confirmed'),
    isNull(sentAtColumn),
    gt(bookings.startsAt, sql`NOW()`),
    lte(bookings.startsAt, upperBound),
  ];
  if (id) conditions.push(eq(bookings.id, id));
  return and(...conditions);
}

async function sweepReminderWindow(kind: ReminderKind): Promise<string[]> {
  const candidates = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(reminderCondition(kind));

  const sentIds: string[] = [];
  for (const candidate of candidates) {
    const sent = await withTransaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(bookings)
        .where(reminderCondition(kind, candidate.id))
        .limit(1)
        .for('update');
      if (!locked) return null;

      const now = new Date();
      if (kind === '24h') {
        await tx
          .update(bookings)
          .set({ reminder24hSentAt: now, updatedAt: now })
          .where(eq(bookings.id, locked.id));
      } else {
        await tx
          .update(bookings)
          .set({ reminder1hSentAt: now, updatedAt: now })
          .where(eq(bookings.id, locked.id));
      }

      const [customer] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, locked.customerId))
        .limit(1);
      const [provider] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, locked.providerId))
        .limit(1);

      const type = kind === '24h' ? 'booking.reminder_24h' : 'booking.reminder_1h';
      const title = kind === '24h' ? 'Service starts in 24 hours' : 'Service starts in 1 hour';
      const body = `Your booking ${locked.bookingCode} starts at ${locked.startsAt.toISOString()}.`;
      const metadata = { bookingId: locked.id };

      await createNotification(tx, {
        userId: locked.customerId,
        type,
        title,
        body,
        metadata,
        sendEmailTo: customer?.email,
      });
      await createNotification(tx, {
        userId: locked.providerId,
        type,
        title,
        body,
        metadata,
        sendEmailTo: provider?.email,
      });
      return locked.id;
    });

    if (sent) sentIds.push(sent);
  }
  return sentIds;
}

/** One-time 24h and 1h reminders for upcoming confirmed bookings. */
export async function sweepBookingReminders(): Promise<{
  sent24hIds: string[];
  sent1hIds: string[];
}> {
  const [sent24hIds, sent1hIds] = await Promise.all([
    sweepReminderWindow('24h'),
    sweepReminderWindow('1h'),
  ]);
  return { sent24hIds, sent1hIds };
}

function isObjectNotFoundError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const httpStatusCode = (err as { $metadata?: { httpStatusCode?: number } }).$metadata
    ?.httpStatusCode;
  return err.name === 'NotFound' || err.name === 'NoSuchKey' || httpStatusCode === 404;
}

/** Purges overdue private KYC documents and appends an immutable audit entry. */
export async function sweepKycPurge(): Promise<string[]> {
  const candidates = await db
    .select()
    .from(providerProfiles)
    .where(
      and(isNotNull(providerProfiles.kycDocS3Key), lte(providerProfiles.kycDocPurgeAt, sql`NOW()`)),
    );

  const purgedIds: string[] = [];
  for (const candidate of candidates) {
    const key = candidate.kycDocS3Key;
    if (!key) continue;

    try {
      await deletePrivateObject(key);
    } catch (err) {
      if (!isObjectNotFoundError(err)) throw err;
    }

    const purged = await withTransaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(providerProfiles)
        .where(
          and(
            eq(providerProfiles.userId, candidate.userId),
            eq(providerProfiles.kycDocS3Key, key),
            lte(providerProfiles.kycDocPurgeAt, sql`NOW()`),
          ),
        )
        .limit(1)
        .for('update');
      if (!locked) return null;

      await tx
        .update(providerProfiles)
        .set({ kycDocS3Key: null, updatedAt: new Date() })
        .where(eq(providerProfiles.userId, locked.userId));
      await writeAuditLog(tx, {
        action: 'kyc.document_purged',
        targetType: 'provider_profile',
        targetId: locked.userId,
      });
      return locked.userId;
    });

    if (purged) purgedIds.push(purged);
  }
  return purgedIds;
}

/** Re-queues failed webhook events that are still within their retry budget. */
export async function sweepFailedWebhooks(): Promise<string[]> {
  const candidates = await db
    .select({ id: webhookEvents.id })
    .from(webhookEvents)
    .where(
      and(
        eq(webhookEvents.status, 'failed'),
        lt(webhookEvents.attempts, webhookEvents.maxAttempts),
        lte(webhookEvents.nextRetryAt, sql`NOW()`),
      ),
    );

  const retriedIds: string[] = [];
  for (const candidate of candidates) {
    const retried = await withTransaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(webhookEvents)
        .where(
          and(
            eq(webhookEvents.id, candidate.id),
            eq(webhookEvents.status, 'failed'),
            lt(webhookEvents.attempts, webhookEvents.maxAttempts),
            lte(webhookEvents.nextRetryAt, sql`NOW()`),
          ),
        )
        .limit(1)
        .for('update');
      if (!locked) return null;

      await tx
        .update(webhookEvents)
        .set({ status: 'received', nextRetryAt: null })
        .where(eq(webhookEvents.id, locked.id));
      return locked.id;
    });

    if (!retried) continue;
    await enqueueWebhookProcessing(retried);
    retriedIds.push(retried);
  }
  return retriedIds;
}

export interface ReconciliationSweepResult {
  expiredIds: string[];
  releasedIds: string[];
  sent24hIds: string[];
  sent1hIds: string[];
  purgedProviderIds: string[];
  retriedEventIds: string[];
  subscriptionSweep: SweepSubscriptionsResult;
}

/** Runs every reconciliation pass once; safe to call repeatedly (idempotent). */
export async function runReconciliationSweep(): Promise<ReconciliationSweepResult> {
  const expiredIds = await sweepExpiredHolds();
  const releasedIds = await sweepAutoReleases();
  const { sent24hIds, sent1hIds } = await sweepBookingReminders();
  const purgedProviderIds = await sweepKycPurge();
  const retriedEventIds = await sweepFailedWebhooks();
  const subscriptionSweep = await sweepSubscriptions();
  return {
    expiredIds,
    releasedIds,
    sent24hIds,
    sent1hIds,
    purgedProviderIds,
    retriedEventIds,
    subscriptionSweep,
  };
}

let activeWorker: Worker | undefined;
let activeWebhookWorker: Worker | undefined;

/** Starts the 1-minute BullMQ sweeper and webhook-processing workers. */
export async function startWorker(): Promise<void> {
  if (activeWorker) return;

  await getSweeperQueue().upsertJobScheduler(
    'reconciliation-sweeper-1m',
    { every: 60_000 },
    { name: 'run-reconciliation-sweep', data: {} },
  );

  activeWorker = new Worker(
    QUEUE_NAMES.SWEEPER,
    async () => {
      await runReconciliationSweep();
    },
    { connection: getRedisConnectionOptions() },
  );

  activeWebhookWorker = new Worker(
    QUEUE_NAMES.WEBHOOKS,
    async (job) => {
      const { webhookEventId } = job.data as { webhookEventId?: string };
      if (!webhookEventId) return;
      await processWebhookEvent(webhookEventId);
    },
    { connection: getRedisConnectionOptions() },
  );

  const shutdown = async (): Promise<void> => {
    await activeWorker?.close();
    await activeWebhookWorker?.close();
    await closeQueues();
    await closeDb();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
}

const entryPoint = process.argv[1]?.replace(/\\/g, '/') ?? '';
if (/(^|\/)worker\.(ts|js)$/.test(entryPoint)) {
  void startWorker().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
