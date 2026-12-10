import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../lib/auth-guard.js';
import { listUserNotifications, markNotificationRead } from './notifications.service.js';

const notificationParamsSchema = z.strictObject({
  id: z.uuid(),
});

/** Notification endpoints for listing and marking user notifications as read. */
export const notificationsRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireAuth);

  app.get('/', async (req) => {
    const items = await listUserNotifications(req.authUser!.id);
    return { notifications: items };
  });

  app.patch('/:id/read', async (req) => {
    const { id } = notificationParamsSchema.parse(req.params);
    const notification = await markNotificationRead(id, req.authUser!.id);
    return { notification };
  });
};
