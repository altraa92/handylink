import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { env } from './config/env.js';
import { db } from './db/index.js';
import { registerErrorHandlers } from './lib/errors.js';
import { adminRoutes, handleSubscriptionWebhookEvent } from './modules/admin/index.js';
import { authRoutes } from './modules/auth/index.js';
import { bookingsRoutes } from './modules/bookings/index.js';
import { disputesRoutes } from './modules/disputes/index.js';
import { listingsRoutes } from './modules/listings/index.js';
import { notificationsRoutes } from './modules/notifications/index.js';
import { payoutsRoutes } from './modules/payouts/index.js';
import { providersRoutes } from './modules/providers/index.js';
import { subscriptionsRoutes } from './modules/subscriptions/index.js';
import { usersRoutes } from './modules/users/index.js';
import { registerSubscriptionWebhookHandler, webhooksRoutes } from './modules/webhooks/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Set of module route plugins already mounted, so Wave 8 tests may re-register them safely. */
    _registeredModules: Set<string>;
  }
}

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true });
  app.decorate('_registeredModules', new Set<string>());

  // Subscriptions are notified through the webhook module without a circular import.
  registerSubscriptionWebhookHandler(handleSubscriptionWebhookEvent);

  const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
  redis.on('error', () => {
    /* surfaced via /health */
  });

  await app.register(cors, { origin: env.APP_URL, credentials: true });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  await app.register(multipart, {
    limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  });
  await app.register(rateLimit, {
    global: true,
    max: env.NODE_ENV === 'test' ? 10_000 : 120,
    timeWindow: '1 minute',
    skipOnError: true,
    errorResponseBuilder: (_req, context) => ({
      statusCode: 429,
      error: {
        code: 'RATE_LIMITED',
        message: `Rate limit exceeded, retry in ${context.after}`,
      },
    }),
  });

  registerErrorHandlers(app);

  app.get('/health', async (_req, reply) => {
    try {
      await db.execute(sql`SELECT 1`);
      if (redis.status === 'wait' || redis.status === 'end') await redis.connect();
      const pong = await redis.ping();
      if (pong !== 'PONG') throw new Error('Redis ping failed');
    } catch (err) {
      app.log.error({ err }, 'Health check failed');
      return reply.status(503).send({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Dependency check failed' },
      });
    }
    return { status: 'ok', db: 'ok', redis: 'ok', timestamp: new Date().toISOString() };
  });

  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(usersRoutes, { prefix: '/api/v1/users' });
  await app.register(notificationsRoutes, { prefix: '/api/v1/notifications' });
  await app.register(providersRoutes, { prefix: '/api/v1/providers' });
  await app.register(listingsRoutes, { prefix: '/api/v1' });
  await app.register(bookingsRoutes, { prefix: '/api/v1' });
  await app.register(webhooksRoutes, { prefix: '/api/v1' });
  await app.register(disputesRoutes, { prefix: '/api/v1' });
  await app.register(payoutsRoutes, { prefix: '/api/v1' });
  await app.register(subscriptionsRoutes, { prefix: '/api/v1' });
  await app.register(adminRoutes, { prefix: '/api/v1/admin' });

  app.addHook('onClose', async () => {
    if (redis.status !== 'end') await redis.quit().catch(() => redis.disconnect());
  });

  return app;
}
