import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UserRole,
  VerifyEmailInput,
} from '@handylink/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, withTransaction } from '../../db/index.js';
import { providerSubscriptions } from '../../db/schema/payouts.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { authTokens, userConsents, users } from '../../db/schema/users.js';
import { writeAuditLog, type DbExecutor } from '../../lib/audit.js';
import {
  generateSecureToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { REFRESH_COOKIE_MAX_AGE_SECONDS, signAccessToken } from '../../lib/jwt.js';
import { sendPasswordResetEmail, sendVerificationEmail } from '../../lib/mailer.js';

export type UserRow = typeof users.$inferSelect;

export interface PublicUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  timezone: string;
  emailVerifiedAt: Date | null;
  isAdultConfirmed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

/** Maps a DB user row to a public-safe DTO without sensitive fields. */
export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    emailVerifiedAt: user.emailVerifiedAt,
    isAdultConfirmed: user.isAdultConfirmed,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Issues and persists a rotating single-use refresh token, returning the raw token. */
export async function createRefreshToken(executor: DbExecutor, userId: string): Promise<string> {
  const rawToken = generateSecureToken();
  await executor.insert(authTokens).values({
    userId,
    type: 'refresh',
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(Date.now() + REFRESH_COOKIE_MAX_AGE_SECONDS * 1000),
  });
  return rawToken;
}

/** Records tos, privacy, and age_18 consent entries for a newly registered user. */
export async function recordRegistrationConsents(
  executor: DbExecutor,
  params: {
    userId: string;
    tosVersion: string;
    privacyVersion: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
): Promise<void> {
  const base = {
    userId: params.userId,
    ipHash: params.ipHash ?? null,
    userAgent: params.userAgent ?? null,
  };
  await executor.insert(userConsents).values([
    { ...base, docType: 'tos', docVersion: params.tosVersion },
    { ...base, docType: 'privacy', docVersion: params.privacyVersion },
    { ...base, docType: 'age_18', docVersion: params.tosVersion },
  ]);
}

/** Creates default provider profile and free subscription rows for a provider account. */
export async function createProviderDefaults(
  executor: DbExecutor,
  userId: string,
): Promise<void> {
  await executor.insert(providerProfiles).values({ userId });
  await executor.insert(providerSubscriptions).values({
    providerId: userId,
    plan: 'free',
    status: 'active',
    paymentProvider: env.PAYMENT_PROVIDER,
  });
}

/** Registers a customer or provider account, persists consents, and sends verification email. */
export async function registerUser(
  input: RegisterInput,
  context: { ipHash: string; userAgent?: string | null },
): Promise<AuthSessionResult> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (existing) {
    throw new AppError(409, 'DUPLICATE_RESOURCE', 'An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);
  const emailVerifyToken = generateSecureToken();

  const { user, refreshToken } = await withTransaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        email: input.email,
        passwordHash,
        role: input.role,
        fullName: input.fullName,
        timezone: input.timezone,
        isAdultConfirmed: true,
      })
      .returning();

    await recordRegistrationConsents(tx, {
      userId: created.id,
      tosVersion: input.tosVersion,
      privacyVersion: input.privacyVersion,
      ipHash: context.ipHash,
      userAgent: context.userAgent,
    });

    if (input.role === 'provider') {
      await createProviderDefaults(tx, created.id);
    }

    await tx.insert(authTokens).values({
      userId: created.id,
      type: 'email_verify',
      tokenHash: sha256Hex(emailVerifyToken),
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
    });

    const rawRefresh = await createRefreshToken(tx, created.id);

    await writeAuditLog(tx, {
      actorUserId: created.id,
      action: 'auth.registered',
      targetType: 'user',
      targetId: created.id,
      metadata: { role: created.role },
      ipHash: context.ipHash,
    });

    return { user: created, refreshToken: rawRefresh };
  });

  await sendVerificationEmail({
    to: user.email,
    fullName: user.fullName,
    token: emailVerifyToken,
  });

  const accessToken = signAccessToken({ sub: user.id, role: user.role, email: user.email });
  return { user: toPublicUser(user), accessToken, refreshToken };
}

/** Verifies an account email address using a single-use verification token. */
export async function verifyEmail(input: VerifyEmailInput): Promise<{ verified: true }> {
  const tokenHash = sha256Hex(input.token);

  await withTransaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, tokenHash), eq(authTokens.type, 'email_verify')))
      .for('update')
      .limit(1);

    if (!tokenRow || tokenRow.usedAt !== null || tokenRow.expiresAt <= new Date()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid or expired verification token');
    }

    const [user] = await tx
      .select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(and(eq(users.id, tokenRow.userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) {
      throw new AppError(400, 'VALIDATION_ERROR', 'User account is no longer active');
    }

    const now = new Date();
    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, tokenRow.id));
    await tx
      .update(users)
      .set({ emailVerifiedAt: user.emailVerifiedAt ?? now, updatedAt: now })
      .where(eq(users.id, user.id));
  });

  return { verified: true };
}

/** Authenticates a user by email and password and issues access + refresh tokens. */
export async function loginUser(input: LoginInput): Promise<AuthSessionResult> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, input.email), isNull(users.deletedAt)))
    .limit(1);

  if (!user || !user.passwordHash) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const refreshToken = await createRefreshToken(db, user.id);
  const accessToken = signAccessToken({ sub: user.id, role: user.role, email: user.email });
  return { user: toPublicUser(user), accessToken, refreshToken };
}

/** Atomically rotates a refresh token cookie and issues a fresh access token. */
export async function refreshSession(rawRefreshToken: string | undefined): Promise<AuthSessionResult> {
  if (!rawRefreshToken) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing refresh token');
  }

  const tokenHash = sha256Hex(rawRefreshToken);

  const { user, refreshToken } = await withTransaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, tokenHash), eq(authTokens.type, 'refresh')))
      .for('update')
      .limit(1);

    if (!tokenRow || tokenRow.usedAt !== null || tokenRow.expiresAt <= new Date()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired refresh token');
    }

    const [activeUser] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, tokenRow.userId), isNull(users.deletedAt)))
      .limit(1);

    if (!activeUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired session');
    }

    await tx
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(eq(authTokens.id, tokenRow.id));

    const nextRefresh = await createRefreshToken(tx, activeUser.id);
    return { user: activeUser, refreshToken: nextRefresh };
  });

  const accessToken = signAccessToken({ sub: user.id, role: user.role, email: user.email });
  return { user: toPublicUser(user), accessToken, refreshToken };
}

/** Revokes the provided refresh token if active. */
export async function logoutUser(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = sha256Hex(rawRefreshToken);
  await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.tokenHash, tokenHash),
        eq(authTokens.type, 'refresh'),
        isNull(authTokens.usedAt),
      ),
    );
}

/** Issues a single-use password reset token and emails it if the account exists. */
export async function forgotPassword(input: ForgotPasswordInput): Promise<void> {
  const [user] = await db
    .select({ id: users.id, email: users.email, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.email, input.email), isNull(users.deletedAt)))
    .limit(1);

  if (!user) return;

  const resetToken = generateSecureToken();
  await db.insert(authTokens).values({
    userId: user.id,
    type: 'password_reset',
    tokenHash: sha256Hex(resetToken),
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
  });

  await sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    token: resetToken,
  });
}

/** Resets password with a single-use reset token, revokes all refresh tokens, and audits. */
export async function resetPassword(
  input: ResetPasswordInput,
  context: { ipHash: string },
): Promise<void> {
  const tokenHash = sha256Hex(input.token);
  const newPasswordHash = await hashPassword(input.password);

  await withTransaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, tokenHash), eq(authTokens.type, 'password_reset')))
      .for('update')
      .limit(1);

    if (!tokenRow || tokenRow.usedAt !== null || tokenRow.expiresAt <= new Date()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid or expired reset token');
    }

    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, tokenRow.userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) {
      throw new AppError(400, 'VALIDATION_ERROR', 'User account is no longer active');
    }

    const now = new Date();
    await tx
      .update(users)
      .set({ passwordHash: newPasswordHash, updatedAt: now })
      .where(eq(users.id, user.id));

    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, tokenRow.id));

    await tx
      .update(authTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(authTokens.userId, user.id),
          eq(authTokens.type, 'refresh'),
          isNull(authTokens.usedAt),
        ),
      );

    await writeAuditLog(tx, {
      actorUserId: user.id,
      action: 'auth.password_reset',
      targetType: 'user',
      targetId: user.id,
      ipHash: context.ipHash,
    });
  });
}
