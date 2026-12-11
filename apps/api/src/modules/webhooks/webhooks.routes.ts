import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import rawBody from 'fastify-raw-body';
import { ingestWebhook } from './webhooks.service.js';

function extractRawBodyBuffer(req: FastifyRequest): Buffer {
  if (Buffer.isBuffer(req.rawBody)) {
    return req.rawBody;
  }
  if (typeof req.rawBody === 'string') {
    return Buffer.from(req.rawBody, 'utf8');
  }
  return Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
}

/**
 * Raw-body HMAC webhook ingestion routes for Stripe and Manual adapters.
 * Mounted under `/api/v1`.
 */
export const webhooksRoutes: FastifyPluginAsync = async (app) => {
  await app.register(rawBody, {
    field: 'rawBody',
    global: false,
    encoding: false,
    runFirst: true,
  });

  app.post('/webhooks/stripe', { config: { rawBody: true } }, async (req) => {
    const rawBodyBuffer = extractRawBodyBuffer(req);
    return ingestWebhook('stripe', rawBodyBuffer, req.headers);
  });

  app.post('/webhooks/manual', { config: { rawBody: true } }, async (req) => {
    const rawBodyBuffer = extractRawBodyBuffer(req);
    return ingestWebhook('manual', rawBodyBuffer, req.headers);
  });
};
