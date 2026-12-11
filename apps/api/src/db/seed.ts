import { FEE_BPS_BY_PLAN, type CancellationPolicy } from '@handylink/shared';
import { and, eq, sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { hashPassword } from '../lib/crypto.js';
import {
  postBookingCapture,
  postEscrowRelease,
  postSubscriptionPayment,
  verifyGlobalLedgerBalance,
} from '../modules/ledger/ledger.service.js';
import { closeDb, withTransaction, type Tx } from './index.js';
import {
  bookings,
  disputes,
  providerProfiles,
  providerSubscriptions,
  providerWeeklyAvailability,
  reviews,
  services,
  userConsents,
  users,
} from './schema/index.js';

const DEMO_PASSWORD = 'DemoPass123!';
const DEFAULT_POLICY: CancellationPolicy = {
  fullRefundHours: 48,
  partialRefundHours: 24,
  partialRefundBps: 5000,
};

const SEED_IDS = {
  users: {
    admin: '00000000-0000-4000-8000-000000000001',
    proProvider: '00000000-0000-4000-8000-000000000002',
    freeProvider: '00000000-0000-4000-8000-000000000003',
    pendingProvider: '00000000-0000-4000-8000-000000000004',
    customer1: '00000000-0000-4000-8000-000000000005',
    customer2: '00000000-0000-4000-8000-000000000006',
  },
  services: {
    proCleaning: '00000000-0000-4000-8100-000000000001',
    proPlumbing: '00000000-0000-4000-8100-000000000002',
    proElectrical: '00000000-0000-4000-8100-000000000003',
    proTutoring: '00000000-0000-4000-8100-000000000004',
    freeCleaning: '00000000-0000-4000-8100-000000000005',
    freePlumbing: '00000000-0000-4000-8100-000000000006',
    freeTutoring: '00000000-0000-4000-8100-000000000007',
  },
  bookings: {
    completed: '00000000-0000-4000-8200-000000000001',
    confirmed: '00000000-0000-4000-8200-000000000002',
    disputed: '00000000-0000-4000-8200-000000000003',
  },
  reviews: {
    completed: '00000000-0000-4000-8300-000000000001',
  },
  disputes: {
    open: '00000000-0000-4000-8400-000000000001',
  },
  subscriptions: {
    pro: '00000000-0000-4000-8500-000000000001',
    free: '00000000-0000-4000-8500-000000000002',
    pending: '00000000-0000-4000-8500-000000000003',
  },
} as const;

type ConsentDocType = 'tos' | 'privacy' | 'contractor_terms' | 'age_18';

function utcDayHour(daysOffset: number, hourUtc: number, minuteUtc = 0): Date {
  const now = new Date();
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysOffset,
      hourUtc,
      minuteUtc,
      0,
      0,
    ),
  );
}

async function ensureUser(
  tx: Tx,
  input: {
    id: string;
    email: string;
    passwordHash: string;
    role: 'customer' | 'provider' | 'admin';
    fullName: string;
    timezone: string;
    emailVerifiedAt: Date;
  },
): Promise<string> {
  await tx
    .insert(users)
    .values({
      id: input.id,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role,
      fullName: input.fullName,
      timezone: input.timezone,
      emailVerifiedAt: input.emailVerifiedAt,
      isAdultConfirmed: true,
    })
    .onConflictDoNothing({ target: users.email });

  const [existing] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (!existing) {
    throw new Error(`Failed to ensure seeded user ${input.email}`);
  }
  return existing.id;
}

async function ensureConsents(
  tx: Tx,
  userId: string,
  docTypes: readonly ConsentDocType[],
): Promise<void> {
  for (const docType of docTypes) {
    const [existing] = await tx
      .select({ id: userConsents.id })
      .from(userConsents)
      .where(and(eq(userConsents.userId, userId), eq(userConsents.docType, docType)))
      .limit(1);

    if (!existing) {
      await tx.insert(userConsents).values({
        userId,
        docType,
        docVersion: '1.0',
      });
    }
  }
}

async function ensureWeeklyAvailability(
  tx: Tx,
  providerId: string,
  days: readonly number[],
  startMinute: number,
  endMinute: number,
): Promise<void> {
  const [existing] = await tx
    .select({ id: providerWeeklyAvailability.id })
    .from(providerWeeklyAvailability)
    .where(eq(providerWeeklyAvailability.providerId, providerId))
    .limit(1);

  if (existing) return;

  await tx.insert(providerWeeklyAvailability).values(
    days.map((dayOfWeek) => ({
      providerId,
      dayOfWeek,
      startMinute,
      endMinute,
    })),
  );
}

async function ensureSubscription(
  tx: Tx,
  input: {
    id: string;
    providerId: string;
    plan: 'free' | 'pro';
    currentPeriodStart?: Date;
    currentPeriodEnd?: Date;
  },
): Promise<string> {
  await tx
    .insert(providerSubscriptions)
    .values({
      id: input.id,
      providerId: input.providerId,
      plan: input.plan,
      status: 'active',
      paymentProvider: 'manual',
      currentPeriodStart: input.currentPeriodStart ?? null,
      currentPeriodEnd: input.currentPeriodEnd ?? null,
    })
    .onConflictDoNothing({ target: providerSubscriptions.providerId });

  const [sub] = await tx
    .select({ id: providerSubscriptions.id })
    .from(providerSubscriptions)
    .where(eq(providerSubscriptions.providerId, input.providerId))
    .limit(1);

  if (!sub) {
    throw new Error(`Failed to ensure subscription for provider ${input.providerId}`);
  }
  return sub.id;
}

async function ensureService(
  tx: Tx,
  input: {
    id: string;
    providerId: string;
    category: 'cleaning' | 'plumbing' | 'electrical' | 'tutoring';
    title: string;
    description: string;
    priceMinor: number;
    durationMinutes: number;
  },
): Promise<string> {
  await tx
    .insert(services)
    .values({
      id: input.id,
      providerId: input.providerId,
      category: input.category,
      title: input.title,
      description: input.description,
      priceMinor: input.priceMinor,
      currency: 'USD',
      durationMinutes: input.durationMinutes,
      photosJson: [],
      isActive: true,
    })
    .onConflictDoNothing({ target: services.id });

  const [row] = await tx
    .select({ id: services.id })
    .from(services)
    .where(eq(services.id, input.id))
    .limit(1);

  if (!row) {
    throw new Error(`Failed to ensure service ${input.title}`);
  }
  return row.id;
}

async function ensureBooking(
  tx: Tx,
  input: {
    id: string;
    bookingCode: string;
    customerId: string;
    providerId: string;
    serviceId: string;
    startsAt: Date;
    endsAt: Date;
    status: 'confirmed' | 'completed' | 'disputed';
    autoReleaseAt: Date | null;
    fundsReleasedAt: Date | null;
    completedAt: Date | null;
    externalPaymentId: string;
    priceMinor: number;
    platformFeeBps: number;
    customerTimezone: string;
    providerTimezone: string;
  },
): Promise<string> {
  await tx
    .insert(bookings)
    .values({
      id: input.id,
      bookingCode: input.bookingCode,
      customerId: input.customerId,
      providerId: input.providerId,
      serviceId: input.serviceId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      status: input.status,
      autoReleaseAt: input.autoReleaseAt,
      fundsReleasedAt: input.fundsReleasedAt,
      completedAt: input.completedAt,
      paymentProvider: 'manual',
      externalPaymentId: input.externalPaymentId,
      currency: 'USD',
      priceMinor: input.priceMinor,
      platformFeeBps: input.platformFeeBps,
      cancellationPolicySnapshot: DEFAULT_POLICY,
      customerTimezone: input.customerTimezone,
      providerTimezone: input.providerTimezone,
    })
    .onConflictDoNothing({ target: bookings.bookingCode });

  const [row] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(eq(bookings.bookingCode, input.bookingCode))
    .limit(1);

  if (!row) {
    throw new Error(`Failed to ensure booking ${input.bookingCode}`);
  }
  return row.id;
}

/**
 * Seeds realistic, idempotent showcase data (users, KYC states, services across
 * all 4 categories, weekly availability, subscriptions, bookings, review, open
 * dispute, and balanced double-entry ledger transactions).
 */
export async function runSeed(): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const verifiedAt = new Date('2025-01-15T12:00:00Z');

  await withTransaction(async (tx) => {
    // 1. Users & Consents
    const adminId = await ensureUser(tx, {
      id: SEED_IDS.users.admin,
      email: 'admin@handylink.local',
      passwordHash,
      role: 'admin',
      fullName: 'HandyLink Admin',
      timezone: 'America/New_York',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, adminId, ['tos', 'privacy', 'age_18']);

    const proProviderId = await ensureUser(tx, {
      id: SEED_IDS.users.proProvider,
      email: 'pro.provider@handylink.local',
      passwordHash,
      role: 'provider',
      fullName: 'Marcus Vance',
      timezone: 'America/New_York',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, proProviderId, ['tos', 'privacy', 'contractor_terms', 'age_18']);

    const freeProviderId = await ensureUser(tx, {
      id: SEED_IDS.users.freeProvider,
      email: 'free.provider@handylink.local',
      passwordHash,
      role: 'provider',
      fullName: 'Elena Rostova',
      timezone: 'America/New_York',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, freeProviderId, ['tos', 'privacy', 'contractor_terms', 'age_18']);

    const pendingProviderId = await ensureUser(tx, {
      id: SEED_IDS.users.pendingProvider,
      email: 'pending.provider@handylink.local',
      passwordHash,
      role: 'provider',
      fullName: 'Devon Brooks',
      timezone: 'America/Chicago',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, pendingProviderId, ['tos', 'privacy', 'contractor_terms', 'age_18']);

    const customer1Id = await ensureUser(tx, {
      id: SEED_IDS.users.customer1,
      email: 'customer1@handylink.local',
      passwordHash,
      role: 'customer',
      fullName: 'Maya Lin',
      timezone: 'America/New_York',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, customer1Id, ['tos', 'privacy', 'age_18']);

    const customer2Id = await ensureUser(tx, {
      id: SEED_IDS.users.customer2,
      email: 'customer2@handylink.local',
      passwordHash,
      role: 'customer',
      fullName: 'Tunde Adeyemi',
      timezone: 'Africa/Lagos',
      emailVerifiedAt: verifiedAt,
    });
    await ensureConsents(tx, customer2Id, ['tos', 'privacy', 'age_18']);

    // 2. Provider Profiles (PostGIS Point in lng, lat order)
    await tx
      .insert(providerProfiles)
      .values({
        userId: proProviderId,
        bio: 'Licensed master technician serving Manhattan & surrounding boroughs with 10+ years of home repair, electrical, and smart-home experience.',
        cityLabel: 'New York, NY',
        location: sql`ST_SetSRID(ST_MakePoint(-74.0060, 40.7128), 4326)::geography`,
        serviceRadiusKm: 35,
        kycStatus: 'approved',
        kycMethod: 'stripe_identity',
        kycReviewedBy: adminId,
        kycReviewedAt: verifiedAt,
        cancellationPolicyJson: DEFAULT_POLICY,
        planTier: 'pro',
      })
      .onConflictDoNothing({ target: providerProfiles.userId });

    await tx
      .insert(providerProfiles)
      .values({
        userId: freeProviderId,
        bio: 'Eco-conscious Brooklyn home specialist offering detail cleaning, drain maintenance, and STEM tutoring.',
        cityLabel: 'Brooklyn, NY',
        location: sql`ST_SetSRID(ST_MakePoint(-73.9442, 40.6782), 4326)::geography`,
        serviceRadiusKm: 25,
        kycStatus: 'approved',
        kycMethod: 'manual_upload',
        kycReviewedBy: adminId,
        kycReviewedAt: verifiedAt,
        cancellationPolicyJson: DEFAULT_POLICY,
        planTier: 'free',
      })
      .onConflictDoNothing({ target: providerProfiles.userId });

    await tx
      .insert(providerProfiles)
      .values({
        userId: pendingProviderId,
        bio: 'Austin-based residential plumber awaiting KYC document verification.',
        cityLabel: 'Austin, TX',
        location: sql`ST_SetSRID(ST_MakePoint(-97.7431, 30.2672), 4326)::geography`,
        serviceRadiusKm: 25,
        kycStatus: 'pending_review',
        kycMethod: 'manual_upload',
        kycDocS3Key: 'kyc/seed-pending-devon-id.pdf',
        cancellationPolicyJson: DEFAULT_POLICY,
        planTier: 'free',
      })
      .onConflictDoNothing({ target: providerProfiles.userId });

    // 3. Weekly Availability
    // Pro: Mon-Sat (1..6), 08:00-18:00 (480..1080)
    await ensureWeeklyAvailability(tx, proProviderId, [1, 2, 3, 4, 5, 6], 480, 1080);
    // Free: Mon-Fri (1..5), 09:00-17:00 (540..1020)
    await ensureWeeklyAvailability(tx, freeProviderId, [1, 2, 3, 4, 5], 540, 1020);

    // 4. Provider Subscriptions + Balanced Subscription Ledger Entry
    const proSubId = await ensureSubscription(tx, {
      id: SEED_IDS.subscriptions.pro,
      providerId: proProviderId,
      plan: 'pro',
      currentPeriodStart: utcDayHour(-10, 0),
      currentPeriodEnd: utcDayHour(20, 0),
    });
    await postSubscriptionPayment(tx, {
      subscriptionId: proSubId,
      amountMinor: env.PRO_PLAN_PRICE_MINOR,
      periodKey: 'seed-initial',
    });

    await ensureSubscription(tx, {
      id: SEED_IDS.subscriptions.free,
      providerId: freeProviderId,
      plan: 'free',
    });

    await ensureSubscription(tx, {
      id: SEED_IDS.subscriptions.pending,
      providerId: pendingProviderId,
      plan: 'free',
    });

    // 5. Services across all 4 categories (Pro: 4 active, Free: 3 active respecting cap)
    const proCleaningId = await ensureService(tx, {
      id: SEED_IDS.services.proCleaning,
      providerId: proProviderId,
      category: 'cleaning',
      title: 'Deep Home & Apartment Cleaning',
      description: 'Top-to-bottom kitchen, bath, and living space sanitization with HEPA filtration.',
      priceMinor: 14000,
      durationMinutes: 120,
    });
    const proPlumbingId = await ensureService(tx, {
      id: SEED_IDS.services.proPlumbing,
      providerId: proProviderId,
      category: 'plumbing',
      title: 'Pipe, Valve & Fixture Repair',
      description: 'Leak diagnostics, shut-off valve replacement, and pressure balancing.',
      priceMinor: 18000,
      durationMinutes: 90,
    });
    await ensureService(tx, {
      id: SEED_IDS.services.proElectrical,
      providerId: proProviderId,
      category: 'electrical',
      title: 'Smart Switch & Outlet Installation',
      description: 'Code-compliant GFCI outlets, dimmer switches, and smart thermostat wiring.',
      priceMinor: 22000,
      durationMinutes: 120,
    });
    await ensureService(tx, {
      id: SEED_IDS.services.proTutoring,
      providerId: proProviderId,
      category: 'tutoring',
      title: 'Homeowner DIY & Electrical Basics Coaching',
      description: 'Hands-on 1-on-1 safety walkthrough for breakers, multimeters, and basic repairs.',
      priceMinor: 9500,
      durationMinutes: 60,
    });

    await ensureService(tx, {
      id: SEED_IDS.services.freeCleaning,
      providerId: freeProviderId,
      category: 'cleaning',
      title: 'Eco-Friendly Move-Out Clean',
      description: 'Plant-based deep clean tailored for apartments and brownstones.',
      priceMinor: 16000,
      durationMinutes: 180,
    });
    const freePlumbingId = await ensureService(tx, {
      id: SEED_IDS.services.freePlumbing,
      providerId: freeProviderId,
      category: 'plumbing',
      title: 'Drain Clearing & Sink Trap Service',
      description: 'Fast mechanical snaking and P-trap seal replacement.',
      priceMinor: 12500,
      durationMinutes: 60,
    });
    await ensureService(tx, {
      id: SEED_IDS.services.freeTutoring,
      providerId: freeProviderId,
      category: 'tutoring',
      title: 'SAT & Calculus 1-on-1 Tutoring',
      description: 'Structured problem-solving sessions for high school and college math.',
      priceMinor: 8000,
      durationMinutes: 60,
    });

    // 6. Bookings + Balanced Double-Entry Ledger
    // 6a. Completed booking (Pro provider, 5% fee) -> capture + release + 5-star review
    const completedStart = utcDayHour(-5, 14);
    const completedEnd = utcDayHour(-5, 16);
    const completedReleaseAt = utcDayHour(-3, 16);
    const completedBookingId = await ensureBooking(tx, {
      id: SEED_IDS.bookings.completed,
      bookingCode: 'HL-SEED01',
      customerId: customer1Id,
      providerId: proProviderId,
      serviceId: proCleaningId,
      startsAt: completedStart,
      endsAt: completedEnd,
      status: 'completed',
      autoReleaseAt: completedReleaseAt,
      fundsReleasedAt: completedReleaseAt,
      completedAt: completedReleaseAt,
      externalPaymentId: 'MAN-HL-SEED01',
      priceMinor: 14000,
      platformFeeBps: FEE_BPS_BY_PLAN.pro,
      customerTimezone: 'America/New_York',
      providerTimezone: 'America/New_York',
    });
    await postBookingCapture(tx, { bookingId: completedBookingId, amountMinor: 14000 });
    await postEscrowRelease(tx, {
      bookingId: completedBookingId,
      providerId: proProviderId,
      amountMinor: 14000,
      feeBps: FEE_BPS_BY_PLAN.pro,
    });

    await tx
      .insert(reviews)
      .values({
        id: SEED_IDS.reviews.completed,
        bookingId: completedBookingId,
        customerId: customer1Id,
        providerId: proProviderId,
        rating: 5,
        comment: 'Spotless work, arrived right on schedule, and explained every detail clearly.',
      })
      .onConflictDoNothing({ target: reviews.bookingId });

    // Sync provider rating & review count from persisted reviews
    const ratingStats = await tx.execute(sql`
      SELECT
        COALESCE(ROUND(AVG(rating)::numeric, 2), 0)::text AS avg_rating,
        COUNT(*)::int AS review_count
      FROM reviews
      WHERE provider_id = ${proProviderId}
    `);
    const avgRating = String(ratingStats.rows[0]?.avg_rating ?? '0');
    const reviewCount = Number(ratingStats.rows[0]?.review_count ?? 0);
    await tx
      .update(providerProfiles)
      .set({ avgRating, reviewCount })
      .where(eq(providerProfiles.userId, proProviderId));

    // 6b. Confirmed upcoming booking (Free provider, 10% fee) -> capture held in escrow
    const confirmedStart = utcDayHour(3, 14);
    const confirmedEnd = utcDayHour(3, 15);
    const confirmedAutoRelease = utcDayHour(5, 15);
    const confirmedBookingId = await ensureBooking(tx, {
      id: SEED_IDS.bookings.confirmed,
      bookingCode: 'HL-SEED02',
      customerId: customer2Id,
      providerId: freeProviderId,
      serviceId: freePlumbingId,
      startsAt: confirmedStart,
      endsAt: confirmedEnd,
      status: 'confirmed',
      autoReleaseAt: confirmedAutoRelease,
      fundsReleasedAt: null,
      completedAt: null,
      externalPaymentId: 'MAN-HL-SEED02',
      priceMinor: 12500,
      platformFeeBps: FEE_BPS_BY_PLAN.free,
      customerTimezone: 'Africa/Lagos',
      providerTimezone: 'America/New_York',
    });
    await postBookingCapture(tx, { bookingId: confirmedBookingId, amountMinor: 12500 });

    // 6c. Open pre-release disputed booking (Pro provider, paid, funds still in escrow)
    const disputedStart = utcDayHour(-2, 15);
    const disputedEnd = utcDayHour(-2, 16, 30);
    const disputedBookingId = await ensureBooking(tx, {
      id: SEED_IDS.bookings.disputed,
      bookingCode: 'HL-SEED03',
      customerId: customer2Id,
      providerId: proProviderId,
      serviceId: proPlumbingId,
      startsAt: disputedStart,
      endsAt: disputedEnd,
      status: 'disputed',
      autoReleaseAt: null,
      fundsReleasedAt: null,
      completedAt: null,
      externalPaymentId: 'MAN-HL-SEED03',
      priceMinor: 18000,
      platformFeeBps: FEE_BPS_BY_PLAN.pro,
      customerTimezone: 'Africa/Lagos',
      providerTimezone: 'America/New_York',
    });
    await postBookingCapture(tx, { bookingId: disputedBookingId, amountMinor: 18000 });

    await tx
      .insert(disputes)
      .values({
        id: SEED_IDS.disputes.open,
        bookingId: disputedBookingId,
        openedByUserId: customer2Id,
        openedAfterRelease: false,
        reason: 'Slow drip persisted under the sink valve two hours after repair.',
        status: 'open',
      })
      .onConflictDoNothing({ target: disputes.bookingId });

    // 7. Verify global double-entry accounting equation invariant
    const balance = await verifyGlobalLedgerBalance(tx);
    if (!balance.isBalanced) {
      throw new Error(
        `Seed ledger unbalanced: deltaMinor=${balance.deltaMinor}, subscriptionDeltaMinor=${balance.subscriptionDeltaMinor}`,
      );
    }
  });
}

const entryPoint = process.argv[1]?.replace(/\\/g, '/') ?? '';
if (/(^|\/)seed\.(ts|js)$/.test(entryPoint)) {
  void runSeed()
    .then(async () => {
      console.log('Database seeded successfully');
      await closeDb();
    })
    .catch(async (err: unknown) => {
      console.error(err);
      await closeDb();
      process.exit(1);
    });
}
