import {
  availabilityExceptionSchema,
  kycDecisionSchema,
  providerProfileUpdateSchema,
  weeklyAvailabilitySchema,
  type AvailabilityExceptionInput,
  type KycDecisionInput,
  type ProviderProfileUpdateInput,
  type WeeklyAvailabilityInput,
} from '@handylink/shared';
import { and, asc, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, withTransaction } from '../../db/index.js';
import {
  providerAvailabilityExceptions,
  providerProfiles,
  providerWeeklyAvailability,
} from '../../db/schema/providers.js';
import { services } from '../../db/schema/services.js';
import { writeAuditLog, type DbExecutor as AuditExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { getPresignedPrivateUrl, uploadPrivateFile } from '../../lib/s3.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getPaymentProvider } from '../payments/factory.js';

const KYC_PURGE_MS = 7 * 24 * 60 * 60 * 1000;
const PRESIGN_SECONDS = 60;

const profileSelection = {
  ...getTableColumns(providerProfiles),
  // Expose the PostGIS point as plain numeric latitude/longitude.
  lat: sql<number | null>`ST_Y(${providerProfiles.location}::geometry)`,
  lng: sql<number | null>`ST_X(${providerProfiles.location}::geometry)`,
};

type ProfileRow = typeof providerProfiles.$inferSelect & {
  lat: number | null;
  lng: number | null;
};

export type ProviderProfileDto = Omit<ProfileRow, 'location' | 'cancellationPolicyJson'> & {
  cancellationPolicy: ProfileRow['cancellationPolicyJson'];
};

function toProfileDto(row: ProfileRow): ProviderProfileDto {
  const { location: _location, cancellationPolicyJson, ...rest } = row;
  return {
    ...rest,
    lat: row.lat === null ? null : Number(row.lat),
    lng: row.lng === null ? null : Number(row.lng),
    cancellationPolicy: cancellationPolicyJson,
  };
}

async function requireProfile(
  executor: AuditExecutor,
  providerId: string,
  lock = false,
): Promise<ProfileRow> {
  const query = executor
    .select(profileSelection)
    .from(providerProfiles)
    .where(eq(providerProfiles.userId, providerId));
  const [row] = lock ? await query.for('update').limit(1) : await query.limit(1);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Provider profile not found');
  return row;
}

/** Updates provider profile fields and, when supplied, the PostGIS location point. */
export async function updateProviderProfile(
  providerId: string,
  input: ProviderProfileUpdateInput,
): Promise<ProviderProfileDto> {
  const parsed = providerProfileUpdateSchema.parse(input);

  await withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    await tx
      .update(providerProfiles)
      .set({
        updatedAt: new Date(),
        ...(parsed.bio !== undefined ? { bio: parsed.bio } : {}),
        ...(parsed.cityLabel !== undefined ? { cityLabel: parsed.cityLabel } : {}),
        ...(parsed.serviceRadiusKm !== undefined
          ? { serviceRadiusKm: parsed.serviceRadiusKm }
          : {}),
        ...(parsed.cancellationPolicy !== undefined
          ? { cancellationPolicyJson: parsed.cancellationPolicy }
          : {}),
        ...(parsed.lat !== undefined && parsed.lng !== undefined
          ? {
              location: sql`ST_SetSRID(ST_MakePoint(${parsed.lng}, ${parsed.lat}), 4326)::geography`,
            }
          : {}),
      })
      .where(eq(providerProfiles.userId, providerId));
  });

  return toProfileDto(await requireProfile(db, providerId));
}

/** Atomically replaces all weekly availability rows for a provider. */
export async function replaceWeeklyAvailability(
  providerId: string,
  slots: WeeklyAvailabilityInput,
): Promise<Array<{ id: string; dayOfWeek: number; startMinute: number; endMinute: number }>> {
  const parsed = weeklyAvailabilitySchema.parse(slots);

  return withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    await tx
      .delete(providerWeeklyAvailability)
      .where(eq(providerWeeklyAvailability.providerId, providerId));

    if (parsed.length === 0) return [];
    return tx
      .insert(providerWeeklyAvailability)
      .values(
        parsed.map((slot: WeeklyAvailabilityInput[number]) => ({
          providerId,
          dayOfWeek: slot.dayOfWeek,
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
        })),
      )
      .returning({
        id: providerWeeklyAvailability.id,
        dayOfWeek: providerWeeklyAvailability.dayOfWeek,
        startMinute: providerWeeklyAvailability.startMinute,
        endMinute: providerWeeklyAvailability.endMinute,
      });
  });
}

/** Adds a one-off blackout window to a provider's availability. */
export async function addAvailabilityException(
  providerId: string,
  input: AvailabilityExceptionInput,
): Promise<typeof providerAvailabilityExceptions.$inferSelect> {
  const parsed = availabilityExceptionSchema.parse(input);

  return withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    const [row] = await tx
      .insert(providerAvailabilityExceptions)
      .values({
        providerId,
        startsAt: new Date(parsed.startsAtUtc),
        endsAt: new Date(parsed.endsAtUtc),
        reason: parsed.reason ?? null,
      })
      .returning();
    return row;
  });
}

/** Creates a Stripe Identity session and marks the provider as pending review. */
export async function startStripeIdentityKyc(
  providerId: string,
): Promise<{ sessionId: string; url: string }> {
  const session = await getPaymentProvider().createIdentityVerificationSession({
    providerId,
    returnUrl: `${env.APP_URL}/provider/kyc/return`,
  });

  await withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    await tx
      .update(providerProfiles)
      .set({
        kycMethod: 'stripe_identity',
        stripeIdentitySessionId: session.sessionId,
        kycStatus: 'pending_review',
        updatedAt: new Date(),
      })
      .where(eq(providerProfiles.userId, providerId));
  });

  return { sessionId: session.sessionId, url: session.url };
}

/** Stores a magic-byte-validated KYC document in the private bucket for review. */
export async function uploadManualKycDocument(
  providerId: string,
  buffer: Buffer,
  ipHash: string,
): Promise<{ kycStatus: 'pending_review'; kycDocS3Key: string }> {
  const uploaded = await uploadPrivateFile(buffer, `kyc/${providerId}`, { allowPdf: true });

  await withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    await tx
      .update(providerProfiles)
      .set({
        kycMethod: 'manual_upload',
        kycDocS3Key: uploaded.key,
        kycStatus: 'pending_review',
        kycRejectionReason: null,
        updatedAt: new Date(),
      })
      .where(eq(providerProfiles.userId, providerId));

    await writeAuditLog(tx, {
      actorUserId: providerId,
      action: 'provider.kyc_uploaded',
      targetType: 'provider',
      targetId: providerId,
      metadata: { kycMethod: 'manual_upload' },
      ipHash,
    });
  });

  return { kycStatus: 'pending_review', kycDocS3Key: uploaded.key };
}

/** Creates or reuses a Stripe Connect account and returns its onboarding link. */
export async function startConnectOnboarding(
  providerId: string,
  email: string,
): Promise<{ accountId: string; onboardingUrl: string }> {
  const profile = await requireProfile(db, providerId);
  const result = await getPaymentProvider().createConnectOnboardingLink({
    providerId,
    email,
    existingAccountId: profile.stripeAccountId,
    returnUrl: `${env.APP_URL}/provider/payouts/return`,
    refreshUrl: `${env.APP_URL}/provider/payouts/refresh`,
  });

  await db
    .update(providerProfiles)
    .set({ stripeAccountId: result.accountId, updatedAt: new Date() })
    .where(eq(providerProfiles.userId, providerId));

  return { accountId: result.accountId, onboardingUrl: result.onboardingUrl };
}

/** Full provider onboarding state for the provider dashboard. */
export async function getProviderDashboard(providerId: string): Promise<{
  profile: ProviderProfileDto;
  weeklyAvailability: Array<{
    id: string;
    dayOfWeek: number;
    startMinute: number;
    endMinute: number;
  }>;
  exceptions: Array<typeof providerAvailabilityExceptions.$inferSelect>;
  activeServiceCount: number;
}> {
  const profile = await requireProfile(db, providerId);
  const weeklyAvailability = await db
    .select({
      id: providerWeeklyAvailability.id,
      dayOfWeek: providerWeeklyAvailability.dayOfWeek,
      startMinute: providerWeeklyAvailability.startMinute,
      endMinute: providerWeeklyAvailability.endMinute,
    })
    .from(providerWeeklyAvailability)
    .where(eq(providerWeeklyAvailability.providerId, providerId))
    .orderBy(asc(providerWeeklyAvailability.dayOfWeek), asc(providerWeeklyAvailability.startMinute));
  const exceptions = await db
    .select()
    .from(providerAvailabilityExceptions)
    .where(eq(providerAvailabilityExceptions.providerId, providerId))
    .orderBy(desc(providerAvailabilityExceptions.startsAt));
  const [activeRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(services)
    .where(and(eq(services.providerId, providerId), eq(services.isActive, true)));

  return {
    profile: toProfileDto(profile),
    weeklyAvailability,
    exceptions,
    activeServiceCount: activeRow?.count ?? 0,
  };
}

/** Admin-only: 60-second presigned URL for a provider's private KYC document. */
export async function getKycDocumentPresignedUrl(
  providerId: string,
  adminUserId: string,
  ipHash: string,
): Promise<{ url: string; expiresInSeconds: number }> {
  const profile = await requireProfile(db, providerId);
  if (!profile.kycDocS3Key) {
    throw new AppError(404, 'NOT_FOUND', 'Provider has no KYC document on file');
  }

  const url = await getPresignedPrivateUrl(profile.kycDocS3Key, PRESIGN_SECONDS);
  await writeAuditLog(db, {
    actorUserId: adminUserId,
    action: 'kyc.document_viewed',
    targetType: 'provider',
    targetId: providerId,
    metadata: { kycDocS3Key: profile.kycDocS3Key },
    ipHash,
  });

  return { url, expiresInSeconds: PRESIGN_SECONDS };
}

/** Admin-only: approves or rejects KYC, schedules purge, audits and notifies. */
export async function reviewProviderKyc(
  providerId: string,
  adminUserId: string,
  input: KycDecisionInput,
  ipHash: string,
): Promise<ProviderProfileDto> {
  const parsed = kycDecisionSchema.parse(input);

  await withTransaction(async (tx) => {
    await requireProfile(tx, providerId, true);
    const now = new Date();

    await tx
      .update(providerProfiles)
      .set({
        kycStatus: parsed.decision,
        kycReviewedBy: adminUserId,
        kycReviewedAt: now,
        kycDocPurgeAt: new Date(now.getTime() + KYC_PURGE_MS),
        kycRejectionReason: parsed.decision === 'rejected' ? (parsed.rejectionReason ?? null) : null,
        updatedAt: now,
      })
      .where(eq(providerProfiles.userId, providerId));

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: parsed.decision === 'approved' ? 'kyc.approved' : 'kyc.rejected',
      targetType: 'provider',
      targetId: providerId,
      metadata: { decision: parsed.decision },
      ipHash,
    });

    await createNotification(tx, {
      userId: providerId,
      type: parsed.decision === 'approved' ? 'kyc.approved' : 'kyc.rejected',
      title:
        parsed.decision === 'approved'
          ? 'Identity verification approved'
          : 'Identity verification requires attention',
      body:
        parsed.decision === 'approved'
          ? 'Your KYC documents were approved. You can now offer services.'
          : (parsed.rejectionReason ?? 'Your KYC documents were rejected.'),
    });
  });

  return toProfileDto(await requireProfile(db, providerId));
}
