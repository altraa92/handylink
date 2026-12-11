import { downgradeSubscriptionSchema, upgradeSubscriptionSchema } from '@handylink/shared';
import type { FastifyInstance, FastifyPluginAsync, preHandlerAsyncHookHandler } from 'fastify';
import { env } from '../../config/env.js';
import { requireAuth, requireRole } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import {
  getProviderSubscription,
  handleSubscriptionRenewalFailed,
  scheduleDowngradeToFree,
  updatePaymentMethodAndRecover,
  upgradeToPro,
} from './subscriptions.service.js';

const providerGuards: preHandlerAsyncHookHandler[] = [requireAuth, requireRole('provider')];

/** Provider subscription management routes. Mounted under `/api/v1`. */
export const subscriptionsRoutes: FastifyPluginAsync = async (app) => {
  const reg = (app as FastifyInstance & { _registeredModules?: Set<string> })._registeredModules;
  if (reg?.has('subscriptions')) return;
  reg?.add('subscriptions');

  app.get('/provider/subscription', { preHandler: providerGuards }, async (req) => {
    return getProviderSubscription(req.authUser!.id);
  });

  app.post('/provider/subscription/upgrade', { preHandler: providerGuards }, async (req) => {
    if (req.body !== undefined) {
      upgradeSubscriptionSchema.parse(req.body);
    }
    return upgradeToPro(req.authUser!.id, sha256Hex(req.ip));
  });

  app.post('/provider/subscription/downgrade', { preHandler: providerGuards }, async (req) => {
    if (req.body !== undefined) {
      downgradeSubscriptionSchema.parse(req.body);
    }
    return scheduleDowngradeToFree(req.authUser!.id, sha256Hex(req.ip));
  });

  app.post(
    '/provider/subscription/update-payment-method',
    { preHandler: providerGuards },
    async (req) => {
      return updatePaymentMethodAndRecover(req.authUser!.id, sha256Hex(req.ip));
    },
  );

  app.post(
    '/provider/subscription/simulate-renewal-failure',
    { preHandler: providerGuards },
    async (req) => {
      if (env.NODE_ENV === 'production' || !env.ALLOW_TEST_HELPERS) {
        throw new AppError(403, 'FORBIDDEN', 'Test helper is disabled in this environment');
      }
      return handleSubscriptionRenewalFailed(req.authUser!.id);
    },
  );
};
