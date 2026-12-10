import { and, eq, isNull } from 'drizzle-orm';
import { withTransaction } from '../../db/index.js';
import { users } from '../../db/schema/users.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { signAccessToken } from '../../lib/jwt.js';
import {
  createProviderDefaults,
  createRefreshToken,
  recordRegistrationConsents,
  toPublicUser,
  type AuthSessionResult,
  type UserRow,
} from './auth.service.js';

export interface GoogleUserProfileInput {
  googleId: string;
  email: string;
  fullName: string;
  role?: 'customer' | 'provider' | 'admin';
  isAdultConfirmed?: boolean;
  tosVersion?: string;
  privacyVersion?: string;
  ipHash?: string | null;
  userAgent?: string | null;
}

/**
 * Provisions, links, or authenticates a user from a verified Google OAuth2 profile.
 * Enforces 18+ age-gate and legal consent capture when creating new accounts.
 */
export async function handleGoogleUserProfile(
  input: GoogleUserProfileInput,
): Promise<AuthSessionResult> {
  if (input.role === 'admin') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Admin accounts cannot self-register');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const targetRole: 'customer' | 'provider' = input.role ?? 'customer';

  const { user, refreshToken } = await withTransaction(async (tx) => {
    let resolvedUser: UserRow | undefined;

    const [byGoogleId] = await tx
      .select()
      .from(users)
      .where(and(eq(users.googleId, input.googleId), isNull(users.deletedAt)))
      .limit(1);

    if (byGoogleId) {
      if (!byGoogleId.emailVerifiedAt) {
        const [updated] = await tx
          .update(users)
          .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
          .where(eq(users.id, byGoogleId.id))
          .returning();
        resolvedUser = updated;
      } else {
        resolvedUser = byGoogleId;
      }
    } else {
      const [byEmail] = await tx
        .select()
        .from(users)
        .where(and(eq(users.email, normalizedEmail), isNull(users.deletedAt)))
        .limit(1);

      if (byEmail) {
        if (byEmail.googleId && byEmail.googleId !== input.googleId) {
          throw new AppError(
            409,
            'DUPLICATE_RESOURCE',
            'Email is already linked to a different Google account',
          );
        }
        const now = new Date();
        const [linked] = await tx
          .update(users)
          .set({
            googleId: input.googleId,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(users.id, byEmail.id))
          .returning();
        resolvedUser = linked;
      } else {
        if (input.isAdultConfirmed !== true) {
          throw new AppError(400, 'AGE_GATE_REQUIRED', 'You must confirm you are 18 or older');
        }
        const tosVersion = input.tosVersion?.trim() || '2026-01';
        const privacyVersion = input.privacyVersion?.trim() || '2026-01';

        const [created] = await tx
          .insert(users)
          .values({
            email: normalizedEmail,
            googleId: input.googleId,
            role: targetRole,
            fullName: input.fullName.trim() || normalizedEmail,
            emailVerifiedAt: new Date(),
            isAdultConfirmed: true,
          })
          .returning();

        await recordRegistrationConsents(tx, {
          userId: created.id,
          tosVersion,
          privacyVersion,
          ipHash: input.ipHash ?? null,
          userAgent: input.userAgent ?? null,
        });

        if (targetRole === 'provider') {
          await createProviderDefaults(tx, created.id);
        }

        await writeAuditLog(tx, {
          actorUserId: created.id,
          action: 'auth.oauth_registered',
          targetType: 'user',
          targetId: created.id,
          metadata: { provider: 'google', role: created.role },
          ipHash: input.ipHash ?? null,
        });

        resolvedUser = created;
      }
    }

    const rawRefresh = await createRefreshToken(tx, resolvedUser.id);
    return { user: resolvedUser, refreshToken: rawRefresh };
  });

  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    email: user.email,
  });

  return { user: toPublicUser(user), accessToken, refreshToken };
}
