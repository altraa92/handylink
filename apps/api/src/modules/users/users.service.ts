import { and, eq, isNull } from 'drizzle-orm';
import { db, withTransaction } from '../../db/index.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { authTokens, users } from '../../db/schema/users.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { toPublicUser, type PublicUser } from '../auth/auth.service.js';

/** Fetches an active user's public profile by ID. */
export async function getUserById(userId: string): Promise<PublicUser> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  return toPublicUser(user);
}

/**
 * Pseudonymizes a user's PII while preserving the users.id row for financial FK integrity.
 * Revokes all active auth tokens, clears KYC doc reference if present, and logs user.erased.
 */
export async function eraseUser(
  userId: string,
  actorUserId: string,
  ipHash?: string | null,
): Promise<{ erased: true }> {
  await withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for('update')
      .limit(1);

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (existing.deletedAt !== null) {
      return;
    }

    const now = new Date();
    await tx
      .update(users)
      .set({
        deletedAt: now,
        email: `deleted_${userId}@anonymized.local`,
        fullName: 'Deleted User',
        phone: null,
        avatarUrl: null,
        passwordHash: null,
        googleId: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId));

    await tx
      .update(authTokens)
      .set({ usedAt: now })
      .where(and(eq(authTokens.userId, userId), isNull(authTokens.usedAt)));

    await tx
      .update(providerProfiles)
      .set({ kycDocS3Key: null, updatedAt: now })
      .where(eq(providerProfiles.userId, userId));

    await writeAuditLog(tx, {
      actorUserId,
      action: 'user.erased',
      targetType: 'user',
      targetId: userId,
      ipHash: ipHash ?? null,
    });
  });

  return { erased: true };
}
