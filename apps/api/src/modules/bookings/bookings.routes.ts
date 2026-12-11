import {
  createBookingSchema,
  manualProofSchema,
  rescheduleBookingSchema,
} from '@handylink/shared';
import type { FastifyPluginAsync, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import {
  cancelBooking,
  createBookingHold,
  getBookingById,
  listUserBookings,
  releaseEscrow,
  rescheduleBooking,
  retryBookingPayment,
  startBookingJob,
  submitManualPaymentProof,
} from './bookings.service.js';
import { getAvailableSlots } from './slots.service.js';

const idParamSchema = z.object({ id: z.uuid() });

const slotsQuerySchema = z.strictObject({
  serviceId: z.uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tz: z.string().min(1).max(64),
});

const emptyBodySchema = z.strictObject({});

const providerGuards: preHandlerAsyncHookHandler[] = [requireAuth, requireRole('provider')];
const customerGuards: preHandlerAsyncHookHandler[] = [requireAuth, requireRole('customer')];
const authGuards: preHandlerAsyncHookHandler[] = [requireAuth];

/**
 * Booking and availability slot endpoints. Mounted under `/api/v1`.
 */
export const bookingsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/providers/:id/slots', { preHandler: optionalAuth }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const query = slotsQuerySchema.parse(req.query);
    return getAvailableSlots({
      providerId: id,
      serviceId: query.serviceId,
      date: query.date,
      customerTimezone: query.tz,
    });
  });

  app.post('/bookings', { preHandler: customerGuards }, async (req, reply) => {
    const input = createBookingSchema.parse(req.body);
    const ipHash = sha256Hex(req.ip);
    const userAgent = req.headers['user-agent'];
    const result = await createBookingHold(req.authUser!.id, input, { ipHash, userAgent });
    return reply.status(201).send(result);
  });

  app.get('/bookings', { preHandler: authGuards }, async (req) => {
    const bookings = await listUserBookings(req.authUser!.id, req.authUser!.role);
    return { bookings };
  });

  app.get('/bookings/:id', { preHandler: authGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const booking = await getBookingById(id, req.authUser!.id, req.authUser!.role);
    return { booking };
  });

  app.post('/bookings/:id/retry-payment', { preHandler: customerGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    return retryBookingPayment(id, req.authUser!.id);
  });

  app.post('/bookings/:id/manual-proof', { preHandler: customerGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    if (!req.isMultipart()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Multipart form data is required');
    }

    const fields: Record<string, string> = {};
    let fileBuffer: Buffer | undefined;

    for await (const part of req.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (part.fieldname === 'file' || !fileBuffer) {
          fileBuffer = buffer;
        }
      } else {
        fields[part.fieldname] = typeof part.value === 'string' ? part.value : String(part.value ?? '');
      }
    }

    if (!fileBuffer) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A proof file is required');
    }

    const { manualBankRef } = manualProofSchema.parse(fields);
    return submitManualPaymentProof(id, req.authUser!.id, { manualBankRef, fileBuffer });
  });

  app.post('/bookings/:id/start', { preHandler: providerGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const booking = await startBookingJob(id, req.authUser!.id);
    return { booking };
  });

  app.post('/bookings/:id/reschedule', { preHandler: customerGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const input = rescheduleBookingSchema.parse(req.body);
    const booking = await rescheduleBooking(id, req.authUser!.id, input);
    return { booking };
  });

  app.post('/bookings/:id/cancel', { preHandler: authGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    emptyBodySchema.parse(req.body ?? {});
    const ipHash = sha256Hex(req.ip);
    return cancelBooking(id, req.authUser!.id, req.authUser!.role, ipHash);
  });

  app.post('/bookings/:id/confirm-completion', { preHandler: customerGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    emptyBodySchema.parse(req.body ?? {});
    return releaseEscrow(id, { type: 'customer', userId: req.authUser!.id });
  });
};
