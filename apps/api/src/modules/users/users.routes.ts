import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import { clearRefreshCookie } from '../../lib/jwt.js';
import { eraseUser, getUserById } from './users.service.js';

/** Authenticated current-user profile and PII erasure routes. */
export const usersRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAuth);

  app.get('/me', async (req) => {
    const user = await getUserById(req.authUser!.id);
    return { user };
  });

  app.delete('/me', async (req, reply) => {
    const result = await eraseUser(req.authUser!.id, req.authUser!.id, sha256Hex(req.ip));
    clearRefreshCookie(reply);
    return result;
  });
};
