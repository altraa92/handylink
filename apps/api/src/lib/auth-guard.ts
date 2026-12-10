import type { UserRole } from '@handylink/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { db } from '../db/index.js';
import { users } from '../db/schema/users.js';
import { AppError } from './errors.js';
import { verifyAccessToken } from './jwt.js';

export interface AuthUser {
  id: string;
  role: UserRole;
  email: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

function extractBearerToken(req: FastifyRequest): string | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1];
}

async function resolveAuthUser(token: string): Promise<AuthUser> {
  const payload = verifyAccessToken(token);
  const [user] = await db
    .select({ id: users.id, role: users.role, email: users.email })
    .from(users)
    .where(and(eq(users.id, payload.sub), isNull(users.deletedAt)))
    .limit(1);

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'User session is no longer active');
  }
  return user;
}

/** Fastify preHandler that requires a valid Bearer access token and non-deleted user. */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing authorization token');
  }
  req.authUser = await resolveAuthUser(token);
}

/** Fastify preHandler factory enforcing that the authenticated user has one of the allowed roles. */
export function requireRole(...roles: UserRole[]): preHandlerAsyncHookHandler {
  return async (req: FastifyRequest): Promise<void> => {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (!roles.includes(req.authUser.role)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
    }
  };
}

/** Fastify preHandler that attaches req.authUser if a valid Bearer token is present. */
export async function optionalAuth(req: FastifyRequest): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) return;
  try {
    req.authUser = await resolveAuthUser(token);
  } catch {
    // Ignore invalid/expired tokens in optional auth
  }
}
