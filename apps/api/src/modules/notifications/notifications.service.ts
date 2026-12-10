import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { notifications } from '../../db/schema/system.js';
import type { DbExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { sendEmail } from '../../lib/mailer.js';

export type NotificationRecord = typeof notifications.$inferSelect;

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  metadata?: Record<string, unknown>;
  sendEmailTo?: string;
}

/** Persists an in-app notification and optionally sends an email copy. */
export async function createNotification(
  executor: DbExecutor,
  input: CreateNotificationInput,
): Promise<NotificationRecord> {
  const [notification] = await executor
    .insert(notifications)
    .values({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      metadataJson: input.metadata ?? {},
    })
    .returning();

  if (input.sendEmailTo) {
    await sendEmail({
      to: input.sendEmailTo,
      subject: input.title,
      text: input.body ?? input.title,
    });
  }

  return notification;
}

/** Lists notifications for a user ordered newest first. */
export async function listUserNotifications(userId: string): Promise<NotificationRecord[]> {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt));
}

/** Marks a notification as read if owned by the requesting user (403 on IDOR, 404 if missing). */
export async function markNotificationRead(
  notificationId: string,
  userId: string,
): Promise<NotificationRecord> {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Notification not found');
  }
  if (existing.userId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this notification');
  }
  if (existing.readAt) {
    return existing;
  }

  const [updated] = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
    .returning();

  return updated ?? existing;
}
