import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
}

function envelope(code: string, message: string, details?: unknown): ErrorEnvelope {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

function pgCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current) {
      const c = (current as { code: unknown }).code;
      if (typeof c === 'string') return c;
    }
    current = 'cause' in current ? (current as { cause: unknown }).cause : null;
  }
  return undefined;
}

export function errorHandler(
  err: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (err instanceof AppError) {
    return reply.status(err.statusCode).send(envelope(err.code, err.message, err.details));
  }
  if (err instanceof ZodError) {
    return reply
      .status(400)
      .send(envelope('VALIDATION_ERROR', 'Request validation failed', err.issues));
  }
  const code = pgCode(err);
  if (code === '23P01') {
    return reply.status(409).send(envelope('SLOT_ALREADY_BOOKED', 'Time slot is already booked'));
  }
  if (code === '23505') {
    return reply.status(409).send(envelope('DUPLICATE_RESOURCE', 'Resource already exists'));
  }
  const status = (err as FastifyError).statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return reply.status(status).send(envelope('BAD_REQUEST', err.message));
  }
  request.log.error({ err }, 'Unhandled error');
  return reply.status(500).send(envelope('INTERNAL_ERROR', 'Internal server error'));
}

export function notFoundHandler(_request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return reply.status(404).send(envelope('NOT_FOUND', 'Route not found'));
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);
}
