import {
  availabilityExceptionSchema,
  providerProfileUpdateSchema,
  weeklyAvailabilitySchema,
} from '@handylink/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import {
  addAvailabilityException,
  getProviderDashboard,
  replaceWeeklyAvailability,
  startConnectOnboarding,
  startStripeIdentityKyc,
  updateProviderProfile,
  uploadManualKycDocument,
} from './providers.service.js';

const connectOnboardSchema = z.strictObject({
  email: z.email().optional(),
});

/** Provider-only onboarding, availability, KYC and dashboard endpoints. */
export const providersRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', requireRole('provider'));

  app.put('/profile', async (req) => {
    const input = providerProfileUpdateSchema.parse(req.body);
    return { profile: await updateProviderProfile(req.authUser!.id, input) };
  });

  app.put('/availability', async (req) => {
    const slots = weeklyAvailabilitySchema.parse(req.body);
    return { weeklyAvailability: await replaceWeeklyAvailability(req.authUser!.id, slots) };
  });

  app.post('/availability/exceptions', async (req, reply) => {
    const input = availabilityExceptionSchema.parse(req.body);
    const exception = await addAvailabilityException(req.authUser!.id, input);
    return reply.status(201).send({ exception });
  });

  app.post('/kyc/stripe-session', async (req) => {
    return startStripeIdentityKyc(req.authUser!.id);
  });

  app.post('/kyc/manual-upload', async (req) => {
    const file = await req.file();
    if (!file) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A KYC document file is required');
    }
    const buffer = await file.toBuffer();
    return uploadManualKycDocument(req.authUser!.id, buffer, sha256Hex(req.ip));
  });

  app.post('/connect/onboard', async (req) => {
    const { email } = connectOnboardSchema.parse(req.body ?? {});
    return startConnectOnboarding(req.authUser!.id, email ?? req.authUser!.email);
  });

  app.get('/dashboard', async (req) => {
    return getProviderDashboard(req.authUser!.id);
  });
};
