import { Queue, type ConnectionOptions, type JobsOptions, type RedisOptions } from 'bullmq';
import { env } from '../config/env.js';

/** Canonical BullMQ queue names used across the API and the worker process. */
export const QUEUE_NAMES = {
  WEBHOOKS: 'webhooks',
  BOOKING_LIFECYCLE: 'booking-lifecycle',
  NOTIFICATIONS: 'notifications',
  SWEEPER: 'reconciliation-sweeper',
} as const;

const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: 100,
  removeOnFail: 500,
};

/**
 * BullMQ requires `maxRetriesPerRequest: null` for its blocking connections.
 * Parse REDIS_URL ourselves so both the queues and the worker share one config.
 */
export function getRedisConnectionOptions(): ConnectionOptions {
  const url = new URL(env.REDIS_URL);
  const dbFromPath = Number.parseInt(url.pathname.replace(/^\/+/, ''), 10);

  const options: RedisOptions = {
    host: url.hostname || '127.0.0.1',
    port: url.port ? Number(url.port) : 6379,
    db: Number.isFinite(dbFromPath) ? dbFromPath : 0,
    maxRetriesPerRequest: null,
  };
  if (url.username) options.username = decodeURIComponent(url.username);
  if (url.password) options.password = decodeURIComponent(url.password);
  return options;
}

const queues = new Map<string, Queue>();

function getOrCreateQueue(name: string): Queue {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: getRedisConnectionOptions(),
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    queues.set(name, queue);
  }
  return queue;
}

export function getWebhooksQueue(): Queue {
  return getOrCreateQueue(QUEUE_NAMES.WEBHOOKS);
}

export function getBookingLifecycleQueue(): Queue {
  return getOrCreateQueue(QUEUE_NAMES.BOOKING_LIFECYCLE);
}

export function getNotificationsQueue(): Queue {
  return getOrCreateQueue(QUEUE_NAMES.NOTIFICATIONS);
}

export function getSweeperQueue(): Queue {
  return getOrCreateQueue(QUEUE_NAMES.SWEEPER);
}

/** Schedules processing of a persisted webhook event (job id dedupes per event). */
export async function enqueueWebhookProcessing(webhookEventId: string): Promise<void> {
  await getWebhooksQueue().add(
    'process-webhook',
    { webhookEventId },
    { jobId: webhookEventId },
  );
}

/** Closes every lazily created queue so test/process shutdown leaves no open handles. */
export async function closeQueues(): Promise<void> {
  const created = [...queues.values()];
  queues.clear();
  await Promise.all(created.map((queue) => queue.close()));
}
