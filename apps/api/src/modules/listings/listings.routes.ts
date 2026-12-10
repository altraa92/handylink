import {
  createReviewSchema,
  createServiceSchema,
  serviceSearchQuerySchema,
  updateServiceSchema,
} from '@handylink/shared';
import type { FastifyPluginAsync, preHandlerAsyncHookHandler } from 'fastify';
import { optionalAuth, requireAuth, requireRole } from '../../lib/auth-guard.js';
import { AppError } from '../../lib/errors.js';
import {
  createReview,
  createService,
  deleteService,
  getServiceById,
  listProviderServices,
  listServiceReviews,
  searchServices,
  updateService,
  uploadServicePhoto,
} from './listings.service.js';

const providerGuards: preHandlerAsyncHookHandler[] = [
  requireAuth,
  requireRole('provider'),
];
const customerGuards: preHandlerAsyncHookHandler[] = [
  requireAuth,
  requireRole('customer'),
];

/** Listing CRUD/search and verified-booking reviews. Mounted under `/api/v1`. */
export const listingsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/services', async (req) => {
    const query = serviceSearchQuerySchema.parse(req.query);
    return searchServices(query);
  });

  app.get('/services/:id', { preHandler: optionalAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return { service: await getServiceById(id, req.authUser) };
  });

  app.get('/services/:id/reviews', async (req) => {
    const { id } = req.params as { id: string };
    return { reviews: await listServiceReviews(id) };
  });

  app.get('/provider/services', { preHandler: providerGuards }, async (req) => {
    return { services: await listProviderServices(req.authUser!.id) };
  });

  app.post('/provider/services', { preHandler: providerGuards }, async (req, reply) => {
    const input = createServiceSchema.parse(req.body);
    const service = await createService(req.authUser!.id, input);
    return reply.status(201).send({ service });
  });

  app.patch('/provider/services/:id', { preHandler: providerGuards }, async (req) => {
    const { id } = req.params as { id: string };
    const input = updateServiceSchema.parse(req.body);
    return { service: await updateService(req.authUser!.id, id, input) };
  });

  app.delete('/provider/services/:id', { preHandler: providerGuards }, async (req) => {
    const { id } = req.params as { id: string };
    return deleteService(req.authUser!.id, id);
  });

  app.post(
    '/provider/services/:id/photos',
    { preHandler: providerGuards },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const file = await req.file();
      if (!file) {
        throw new AppError(400, 'VALIDATION_ERROR', 'A photo file is required');
      }
      const buffer = await file.toBuffer();
      const result = await uploadServicePhoto(req.authUser!.id, id, buffer);
      return reply.status(201).send(result);
    },
  );

  app.post('/bookings/:id/reviews', { preHandler: customerGuards }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const input = createReviewSchema.parse(req.body);
    const review = await createReview(req.authUser!.id, id, input);
    return reply.status(201).send({ review });
  });
};
