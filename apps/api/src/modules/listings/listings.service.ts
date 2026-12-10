import {
  createReviewSchema,
  createServiceSchema,
  MAX_ACTIVE_SERVICES_BY_PLAN,
  updateServiceSchema,
  type CreateReviewInput,
  type CreateServiceInput,
  type KycStatus,
  type ServiceCategory,
  type ServiceSearchQuery,
  type SubscriptionPlan,
  type UpdateServiceInput,
} from '@handylink/shared';
import {
  and,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, withTransaction, type Tx } from '../../db/index.js';
import { bookings, reviews } from '../../db/schema/bookings.js';
import { disputes } from '../../db/schema/disputes.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { services } from '../../db/schema/services.js';
import { users } from '../../db/schema/users.js';
import type { DbExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { uploadPublicFile } from '../../lib/s3.js';

const MAX_PHOTOS = 10;

type ServiceRow = typeof services.$inferSelect;

export interface ServiceDto {
  id: string;
  providerId: string;
  category: ServiceCategory;
  title: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  photos: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ServiceDetailDto extends ServiceDto {
  provider: {
    id: string;
    fullName: string;
    planTier: SubscriptionPlan;
    kycStatus: KycStatus;
    avgRating: number;
    reviewCount: number;
    cityLabel: string | null;
  };
}

export interface ServiceSearchItem {
  id: string;
  providerId: string;
  providerName: string;
  planTier: SubscriptionPlan;
  avgRating: number;
  reviewCount: number;
  cityLabel: string | null;
  category: ServiceCategory;
  title: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  photos: string[];
  distanceKm: number | null;
}

function toPhotos(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

function toServiceDto(row: ServiceRow): ServiceDto {
  return {
    id: row.id,
    providerId: row.providerId,
    category: row.category,
    title: row.title,
    description: row.description,
    priceMinor: row.priceMinor,
    currency: row.currency,
    durationMinutes: row.durationMinutes,
    photos: toPhotos(row.photosJson),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function countActiveServices(executor: DbExecutor, providerId: string): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(services)
    .where(and(eq(services.providerId, providerId), eq(services.isActive, true)));
  return row?.count ?? 0;
}

/**
 * Locks a provider's profile row and rejects a new/activated listing when the
 * plan's active-listing allowance is already exhausted.
 */
async function assertListingCapacity(tx: Tx, providerId: string): Promise<void> {
  const [profile] = await tx
    .select({ planTier: providerProfiles.planTier })
    .from(providerProfiles)
    .where(eq(providerProfiles.userId, providerId))
    .for('update')
    .limit(1);
  if (!profile) {
    throw new AppError(404, 'NOT_FOUND', 'Provider profile not found');
  }

  const maxActive = MAX_ACTIVE_SERVICES_BY_PLAN[profile.planTier];
  const activeCount = await countActiveServices(tx, providerId);
  if (activeCount >= maxActive) {
    throw new AppError(
      422,
      'LISTING_CAP_EXCEEDED',
      `Your ${profile.planTier} plan allows at most ${maxActive} active listings`,
      { activeCount, maxActive },
    );
  }
}

/**
 * Keeps the `maxActive` most recently updated active services active and
 * soft-deactivates the excess. Reused on Pro -> Free downgrade (T13).
 */
export async function enforceActiveListingCap(
  tx: Tx,
  providerId: string,
  maxActive: number,
): Promise<Array<{ id: string; title: string }>> {
  const active = await tx
    .select({ id: services.id, title: services.title })
    .from(services)
    .where(and(eq(services.providerId, providerId), eq(services.isActive, true)))
    .orderBy(desc(services.updatedAt));

  const excess = maxActive >= 0 ? active.slice(maxActive) : active;
  if (excess.length === 0) return [];

  await tx
    .update(services)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      inArray(
        services.id,
        excess.map((service) => service.id),
      ),
    );

  return excess.map((service) => ({ id: service.id, title: service.title }));
}

/** Creates a service, enforcing the Free/Pro active-listing cap under a row lock. */
export async function createService(
  providerId: string,
  input: CreateServiceInput,
): Promise<ServiceDto> {
  const parsed = createServiceSchema.parse(input);

  return withTransaction(async (tx) => {
    if (parsed.isActive !== false) {
      await assertListingCapacity(tx, providerId);
    }

    const [row] = await tx
      .insert(services)
      .values({
        providerId,
        category: parsed.category,
        title: parsed.title,
        description: parsed.description,
        priceMinor: parsed.priceMinor,
        currency: env.DEFAULT_CURRENCY,
        durationMinutes: parsed.durationMinutes,
        photosJson: parsed.photos ?? [],
        isActive: parsed.isActive ?? true,
      })
      .returning();
    return toServiceDto(row);
  });
}

/** Updates an owned service; activating a draft re-checks the listing cap. */
export async function updateService(
  providerId: string,
  serviceId: string,
  input: UpdateServiceInput,
): Promise<ServiceDto> {
  const parsed = updateServiceSchema.parse(input);

  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(services)
      .where(eq(services.id, serviceId))
      .for('update')
      .limit(1);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Service not found');
    if (existing.providerId !== providerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this service');
    }

    if (parsed.isActive === true && !existing.isActive) {
      await assertListingCapacity(tx, providerId);
    }

    const patch: Partial<typeof services.$inferInsert> = { updatedAt: new Date() };
    if (parsed.category !== undefined) patch.category = parsed.category;
    if (parsed.title !== undefined) patch.title = parsed.title;
    if (parsed.description !== undefined) patch.description = parsed.description;
    if (parsed.priceMinor !== undefined) patch.priceMinor = parsed.priceMinor;
    if (parsed.durationMinutes !== undefined) patch.durationMinutes = parsed.durationMinutes;
    if (parsed.photos !== undefined) patch.photosJson = parsed.photos;
    if (parsed.isActive !== undefined) patch.isActive = parsed.isActive;

    const [row] = await tx
      .update(services)
      .set(patch)
      .where(eq(services.id, serviceId))
      .returning();
    return toServiceDto(row);
  });
}

/** Soft-deactivates a service that has bookings, otherwise removes it entirely. */
export async function deleteService(
  providerId: string,
  serviceId: string,
): Promise<{ deleted: true }> {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(services)
      .where(eq(services.id, serviceId))
      .for('update')
      .limit(1);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Service not found');
    if (existing.providerId !== providerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this service');
    }

    const [bookingCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(bookings)
      .where(eq(bookings.serviceId, serviceId));

    if ((bookingCount?.count ?? 0) > 0) {
      await tx
        .update(services)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(services.id, serviceId));
    } else {
      await tx.delete(services).where(eq(services.id, serviceId));
    }

    return { deleted: true } as const;
  });
}

/** Validates, uploads and appends a public service photo (max 10). */
export async function uploadServicePhoto(
  providerId: string,
  serviceId: string,
  buffer: Buffer,
): Promise<{ key: string; publicUrl: string; photos: string[] }> {
  const [existing] = await db.select().from(services).where(eq(services.id, serviceId)).limit(1);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Service not found');
  if (existing.providerId !== providerId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this service');
  }

  const photos = toPhotos(existing.photosJson);
  if (photos.length >= MAX_PHOTOS) {
    throw new AppError(422, 'PHOTO_LIMIT_EXCEEDED', `A service can have at most ${MAX_PHOTOS} photos`);
  }

  const uploaded = await uploadPublicFile(buffer, `services/${serviceId}`);
  const updatedPhotos = [...photos, uploaded.publicUrl];
  await db
    .update(services)
    .set({ photosJson: updatedPhotos, updatedAt: new Date() })
    .where(eq(services.id, serviceId));

  return { key: uploaded.key, publicUrl: uploaded.publicUrl, photos: updatedPhotos };
}

/** Lists every service (active and inactive) owned by a provider. */
export async function listProviderServices(providerId: string): Promise<ServiceDto[]> {
  const rows = await db
    .select()
    .from(services)
    .where(eq(services.providerId, providerId))
    .orderBy(desc(services.createdAt));
  return rows.map(toServiceDto);
}

/** Public service detail, hiding unapproved/deleted providers unless owner or admin. */
export async function getServiceById(
  serviceId: string,
  requester?: { id: string; role: 'customer' | 'provider' | 'admin' },
): Promise<ServiceDetailDto> {
  const [row] = await db
    .select({
      ...getTableColumns(services),
      providerName: users.fullName,
      planTier: providerProfiles.planTier,
      kycStatus: providerProfiles.kycStatus,
      avgRating: providerProfiles.avgRating,
      reviewCount: providerProfiles.reviewCount,
      cityLabel: providerProfiles.cityLabel,
      providerDeletedAt: users.deletedAt,
    })
    .from(services)
    .innerJoin(providerProfiles, eq(providerProfiles.userId, services.providerId))
    .innerJoin(users, eq(users.id, services.providerId))
    .where(eq(services.id, serviceId))
    .limit(1);

  if (!row) throw new AppError(404, 'NOT_FOUND', 'Service not found');

  const hidden = row.kycStatus !== 'approved' || row.providerDeletedAt !== null;
  const isOwner = requester?.id === row.providerId;
  const isAdmin = requester?.role === 'admin';
  if (hidden && !isOwner && !isAdmin) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found');
  }

  return {
    ...toServiceDto(row),
    provider: {
      id: row.providerId,
      fullName: row.providerName,
      planTier: row.planTier,
      kycStatus: row.kycStatus,
      avgRating: Number(row.avgRating),
      reviewCount: row.reviewCount,
      cityLabel: row.cityLabel,
    },
  };
}

/** Public, filterable, proximity-aware and Pro-boosted service search. */
export async function searchServices(query: ServiceSearchQuery): Promise<{
  data: ServiceSearchItem[];
  meta: { page: number; limit: number; total: number };
}> {
  const hasGeo = query.lat !== undefined && query.lng !== undefined;
  const geoPoint: SQL | null = hasGeo
    ? sql`ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography`
    : null;
  const distanceM: SQL<number | null> = geoPoint
    ? sql<number | null>`ST_Distance(${providerProfiles.location}, ${geoPoint})`
    : sql<number | null>`NULL::double precision`;

  const conditions: SQL[] = [
    eq(services.isActive, true),
    eq(providerProfiles.kycStatus, 'approved'),
    isNull(users.deletedAt),
  ];

  if (query.category !== undefined) {
    conditions.push(eq(services.category, query.category));
  }
  if (query.q !== undefined && query.q.length > 0) {
    const pattern = `%${query.q}%`;
    conditions.push(sql`(${ilike(services.title, pattern)} OR ${ilike(services.description, pattern)})`);
  }
  if (query.minPrice !== undefined) {
    conditions.push(sql`${services.priceMinor} >= ${query.minPrice}`);
  }
  if (query.maxPrice !== undefined) {
    conditions.push(sql`${services.priceMinor} <= ${query.maxPrice}`);
  }
  if (query.minRating !== undefined) {
    conditions.push(sql`${providerProfiles.avgRating} >= ${query.minRating}`);
  }
  if (geoPoint) {
    const radiusKm = query.radiusKm ?? null;
    conditions.push(sql`
      ${isNotNull(providerProfiles.location)}
      AND ST_DWithin(
        ${providerProfiles.location},
        ${geoPoint},
        (
          CASE WHEN ${radiusKm}::double precision IS NOT NULL
            THEN LEAST(${radiusKm}::double precision, ${providerProfiles.serviceRadiusKm}::double precision)
            ELSE ${providerProfiles.serviceRadiusKm}::double precision
          END
        ) * 1000
      )
    `);
  }

  const where = and(...conditions);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(services)
    .innerJoin(providerProfiles, eq(providerProfiles.userId, services.providerId))
    .innerJoin(users, eq(users.id, services.providerId))
    .where(where);

  const orderBy: SQL[] = [];
  switch (query.sort) {
    case 'distance':
      orderBy.push(sql`${distanceM} ASC NULLS LAST`, desc(providerProfiles.avgRating));
      break;
    case 'price_asc':
      orderBy.push(sql`${services.priceMinor} ASC`);
      break;
    case 'price_desc':
      orderBy.push(sql`${services.priceMinor} DESC`);
      break;
    case 'rating':
      orderBy.push(desc(providerProfiles.avgRating), desc(providerProfiles.reviewCount));
      break;
    case 'recommended':
    default:
      orderBy.push(
        sql`CASE WHEN ${providerProfiles.planTier} = 'pro' THEN 0 ELSE 1 END ASC`,
        sql`${distanceM} ASC NULLS LAST`,
        desc(providerProfiles.avgRating),
        desc(services.createdAt),
      );
      break;
  }

  const rows = await db
    .select({
      id: services.id,
      providerId: services.providerId,
      providerName: users.fullName,
      planTier: providerProfiles.planTier,
      avgRating: providerProfiles.avgRating,
      reviewCount: providerProfiles.reviewCount,
      cityLabel: providerProfiles.cityLabel,
      category: services.category,
      title: services.title,
      description: services.description,
      priceMinor: services.priceMinor,
      currency: services.currency,
      durationMinutes: services.durationMinutes,
      photos: services.photosJson,
      distanceM,
    })
    .from(services)
    .innerJoin(providerProfiles, eq(providerProfiles.userId, services.providerId))
    .innerJoin(users, eq(users.id, services.providerId))
    .where(where)
    .orderBy(...orderBy)
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  return {
    data: rows.map(
      (row): ServiceSearchItem => ({
        id: row.id,
        providerId: row.providerId,
        providerName: row.providerName,
        planTier: row.planTier,
        avgRating: Number(row.avgRating),
        reviewCount: row.reviewCount,
        cityLabel: row.cityLabel,
        category: row.category,
        title: row.title,
        description: row.description,
        priceMinor: row.priceMinor,
        currency: row.currency,
        durationMinutes: row.durationMinutes,
        photos: toPhotos(row.photos),
        distanceKm: row.distanceM === null ? null : Number(row.distanceM) / 1000,
      }),
    ),
    meta: { page: query.page, limit: query.limit, total: countRow?.count ?? 0 },
  };
}

/** Creates a review for a completed, non-fully-refunded booking and re-aggregates ratings. */
export async function createReview(
  customerId: string,
  bookingId: string,
  input: CreateReviewInput,
): Promise<typeof reviews.$inferSelect> {
  const parsed = createReviewSchema.parse(input);

  return withTransaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for('update')
      .limit(1);
    if (!booking) throw new AppError(404, 'NOT_FOUND', 'Booking not found');
    if (booking.customerId !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this booking');
    }
    if (booking.status !== 'completed') {
      throw new AppError(
        400,
        'INVALID_STATE_TRANSITION',
        'Only completed bookings can be reviewed',
      );
    }

    const [dispute] = await tx
      .select({ resolution: disputes.resolution })
      .from(disputes)
      .where(eq(disputes.bookingId, bookingId))
      .limit(1);
    if (dispute?.resolution === 'full_refund') {
      throw new AppError(400, 'INVALID_STATE_TRANSITION', 'Cannot review a fully refunded booking');
    }

    const [review] = await tx
      .insert(reviews)
      .values({
        bookingId,
        customerId,
        providerId: booking.providerId,
        rating: parsed.rating,
        comment: parsed.comment ?? null,
      })
      .returning();

    // Atomic aggregation inside the same transaction as the review insert.
    await tx.execute(sql`
      UPDATE provider_profiles
      SET avg_rating = COALESCE(
            (SELECT ROUND(AVG(rating), 2) FROM reviews WHERE provider_id = ${booking.providerId}),
            0
          ),
          review_count = (SELECT COUNT(*)::int FROM reviews WHERE provider_id = ${booking.providerId}),
          updated_at = NOW()
      WHERE user_id = ${booking.providerId}
    `);

    return review;
  });
}

/** Reviews for every booking of a service, newest first, with reviewer names. */
export async function listServiceReviews(serviceId: string): Promise<
  Array<{
    id: string;
    bookingId: string;
    customerId: string;
    providerId: string;
    rating: number;
    comment: string | null;
    createdAt: Date;
    reviewerName: string;
  }>
> {
  return db
    .select({
      id: reviews.id,
      bookingId: reviews.bookingId,
      customerId: reviews.customerId,
      providerId: reviews.providerId,
      rating: reviews.rating,
      comment: reviews.comment,
      createdAt: reviews.createdAt,
      reviewerName: users.fullName,
    })
    .from(reviews)
    .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .innerJoin(users, eq(users.id, reviews.customerId))
    .where(eq(bookings.serviceId, serviceId))
    .orderBy(desc(reviews.createdAt));
}
