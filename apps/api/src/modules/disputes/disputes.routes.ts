import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import {
  getDisputeById,
  openDispute,
  uploadDisputeEvidence,
} from './disputes.service.js';

const idParamSchema = z.object({ id: z.uuid() });

/**
 * Dispute endpoints. Mounted under `/api/v1`.
 *
 * - `POST /bookings/:id/disputes` opens a pre- or post-release dispute.
 * - `POST /disputes/:id/evidence` attaches magic-byte-validated private evidence.
 * - `GET /disputes/:id` returns the dispute, its evidence and booking.
 */
export const disputesRoutes: FastifyPluginAsync = async (app) => {
  const reg = (app as FastifyInstance & { _registeredModules?: Set<string> })._registeredModules;
  if (reg?.has('disputes')) return;
  reg?.add('disputes');

  app.post('/bookings/:id/disputes', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const ipHash = sha256Hex(req.ip);
    const result = await openDispute(id, req.authUser!.id, req.body as { reason: string }, ipHash);
    return reply.status(201).send(result);
  });

  app.post('/disputes/:id/evidence', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);

    if (!req.isMultipart()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Multipart form data is required');
    }

    let fileBuffer: Buffer | undefined;
    let description: string | undefined;

    for await (const part of req.parts()) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (part.fieldname === 'file' || !fileBuffer) {
          fileBuffer = buffer;
        }
      } else if (part.fieldname === 'description' && typeof part.value === 'string') {
        description = part.value;
      }
    }

    if (!fileBuffer) {
      throw new AppError(400, 'VALIDATION_ERROR', 'An evidence file is required');
    }

    const result = await uploadDisputeEvidence(id, req.authUser!.id, req.authUser!.role, {
      fileBuffer,
      description,
    });
    return reply.status(201).send(result);
  });

  app.get('/disputes/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    return getDisputeById(id, req.authUser!.id, req.authUser!.role);
  });
};
