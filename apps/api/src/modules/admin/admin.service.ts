import {
  BOOKING_STATUSES,
  DISPUTE_STATUSES,
  MAX_ACTIVE_SERVICES_BY_PLAN,
  USER_ROLES,
  type BookingStatus,
  type DisputeStatus,
  type DisbursePayoutInput,
  type DisputeWriteoffInput,
  type KycDecisionInput,
  type ResolveDisputeInput,
} from '@handylink/shared';
import { and, count, desc, eq, getTableColumns, ilike, isNull, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, withTransaction } from '../../db/index.js';
import {
  auditLogs,
  bookings,
  disputes,
  providerProfiles,
  providerSubscriptions,
  services,
  users,
  webhookEvents,
} from '../../db/schema/index.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { handlePaymentSucceeded } from '../bookings/bookings.service.js';
import { listDisputes, resolveDispute, writeoffDisputeDeficit } from '../disputes/disputes.service.js';
import { verifyGlobalLedgerBalance, listRecentLedgerTransactions } from '../ledger/ledger.service.js';
import { enforceActiveListingCap } from '../listings/listings.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import {
  disburseProviderPayout,
  exportAdminPayoutsBatchCsv,
  listAdminPayouts,
} from '../payouts/payouts.service.js';
import { getKycDocumentPresignedUrl, reviewProviderKyc } from '../providers/providers.service.js';
import {
  handleSubscriptionRenewalFailed,
  updatePaymentMethodAndRecover,
} from '../subscriptions/subscriptions.service.js';
import { eraseUser } from '../users/users.service.js';
import {
  listWebhookEvents,
  replayWebhookEvent,
  type ListWebhookEventsFilters,
  type SubscriptionWebhookContext,
  type SubscriptionWebhookEventType,
} from '../webhooks/webhooks.service.js';

/**
 * Admin Orchestration service. Every sensitive administrative read appends an
 * immutable audit entry; mutations either append their own domain audit entry
 * via the owning module or append one here.
 */

interface Pagination {
  page?: number;
  limit?: number;
}

function paginationOf(query: Pagination): { page: number; limit: number } {
  return {
    page: Math.max(1, Math.trunc(query.page ?? 1)),
    limit: Math.min(100, Math.max(1, Math.trunc(query.limit ?? 20))),
  };
}

async function auditAdminRead(
  adminUserId: string,
  action: string,
  ipHash: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await writeAuditLog(db, {
    actorUserId: adminUserId,
    action,
    targetType: 'admin',
    metadata,
    ipHash,
  });
}

async function countUsers(where?: SQL): Promise<number> {
  const [row] = await db.select({ value: count() }).from(users).where(where);
  return row?.value ?? 0;
}

export async function getAdminKpis(adminUserId: string, ipHash: string) {
  const [totalUsers, totalProviders, pendingKycRows, bookingRows, openDisputeRows, deadLetterRows, ledger] =
    await Promise.all([
      countUsers(isNull(users.deletedAt)),
      countUsers(and(eq(users.role, 'provider'), isNull(users.deletedAt))),
      db
        .select({ value: count() })
        .from(providerProfiles)
        .where(eq(providerProfiles.kycStatus, 'pending_review')),
      db.select({ value: count() }).from(bookings),
      db.select({ value: count() }).from(disputes).where(eq(disputes.status, 'open')),
      db.select({ value: count() }).from(webhookEvents).where(eq(webhookEvents.status, 'dead_lettered')),
      verifyGlobalLedgerBalance(db),
    ]);

  await auditAdminRead(adminUserId, 'admin.kpis_viewed', ipHash);

  return {
    totalUsers,
    totalProviders,
    pendingKycCount: pendingKycRows[0]?.value ?? 0,
    totalBookings: bookingRows[0]?.value ?? 0,
    openDisputesCount: openDisputeRows[0]?.value ?? 0,
    deadLetterWebhooksCount: deadLetterRows[0]?.value ?? 0,
    ledger,
  };
}

/** Paginated, passwordHash-free user directory for the admin console. */
export async function listAdminUsers(
  adminUserId: string,
  ipHash: string,
  query: Pagination & { role?: (typeof USER_ROLES)[number]; q?: string },
) {
  const { page, limit } = paginationOf(query);
  const conditions: SQL[] = [isNull(users.deletedAt)];
  if (query.role && USER_ROLES.includes(query.role)) {
    conditions.push(eq(users.role, query.role));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    const search = or(ilike(users.email, pattern), ilike(users.fullName, pattern));
    if (search) conditions.push(search);
  }
  const where = and(...conditions);

  const [totalRow] = await db.select({ value: count() }).from(users).where(where);
  const data = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      fullName: users.fullName,
      phone: users.phone,
      avatarUrl: users.avatarUrl,
      timezone: users.timezone,
      emailVerifiedAt: users.emailVerifiedAt,
      isAdultConfirmed: users.isAdultConfirmed,
      deletedAt: users.deletedAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(limit)
    .offset((page - 1) * limit);

  await auditAdminRead(adminUserId, 'admin.users_viewed', ipHash, {
    page,
    limit,
    role: query.role ?? null,
    hasQuery: Boolean(query.q),
  });

  return { data, meta: { page, limit, total: totalRow?.value ?? 0 } };
}

export async function eraseUserAsAdmin(targetId: string, adminUserId: string, ipHash: string) {
  return eraseUser(targetId, adminUserId, ipHash);
}

/** Providers awaiting KYC review, joined with their user contact details. */
export async function listPendingKyc(adminUserId: string, ipHash: string) {
  const providers = await db
    .select({
      providerId: providerProfiles.userId,
      email: users.email,
      fullName: users.fullName,
      kycStatus: providerProfiles.kycStatus,
      kycMethod: providerProfiles.kycMethod,
      updatedAt: providerProfiles.updatedAt,
    })
    .from(providerProfiles)
    .innerJoin(users, eq(users.id, providerProfiles.userId))
    .where(eq(providerProfiles.kycStatus, 'pending_review'))
    .orderBy(desc(providerProfiles.updatedAt));

  await auditAdminRead(adminUserId, 'admin.kyc_pending_viewed', ipHash, {
    count: providers.length,
  });

  return { providers };
}

export async function getKycUrlAsAdmin(
  providerId: string,
  adminUserId: string,
  ipHash: string,
) {
  return getKycDocumentPresignedUrl(providerId, adminUserId, ipHash);
}

export async function reviewKycAsAdmin(
  providerId: string,
  adminUserId: string,
  input: KycDecisionInput,
  ipHash: string,
) {
  return reviewProviderKyc(providerId, adminUserId, input, ipHash);
}

/** Paginated admin booking overview with service title and participant names. */
export async function listAdminBookings(
  adminUserId: string,
  ipHash: string,
  query: Pagination & { status?: BookingStatus },
) {
  const { page, limit } = paginationOf(query);
  const customer = alias(users, 'admin_booking_customer');
  const provider = alias(users, 'admin_booking_provider');
  const where =
    query.status && BOOKING_STATUSES.includes(query.status)
      ? eq(bookings.status, query.status)
      : undefined;

  const [totalRow] = await db.select({ value: count() }).from(bookings).where(where);
  const data = await db
    .select({
      ...getTableColumns(bookings),
      serviceTitle: services.title,
      customerName: customer.fullName,
      customerEmail: customer.email,
      providerName: provider.fullName,
      providerEmail: provider.email,
    })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(customer, eq(customer.id, bookings.customerId))
    .innerJoin(provider, eq(provider.id, bookings.providerId))
    .where(where)
    .orderBy(desc(bookings.createdAt), desc(bookings.id))
    .limit(limit)
    .offset((page - 1) * limit);

  await auditAdminRead(adminUserId, 'admin.bookings_viewed', ipHash, {
    page,
    limit,
    status: query.status ?? null,
  });

  return { data, meta: { page, limit, total: totalRow?.value ?? 0 } };
}

/** Approves a manual-payment proof by capturing the booking via the payment port. */
export async function approveManualPayment(
  bookingId: string,
  adminUserId: string,
  ipHash: string,
) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);
  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  if (booking.status !== 'payment_pending_review') {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      'Booking is not awaiting manual payment review',
    );
  }

  const result = await handlePaymentSucceeded({ bookingId, provider: 'manual' });

  await writeAuditLog(db, {
    actorUserId: adminUserId,
    action: 'booking.manual_payment_approved',
    targetType: 'booking',
    targetId: bookingId,
    metadata: {
      bookingCode: booking.bookingCode,
      status: result.booking.status,
    },
    ipHash,
  });

  return { booking: result.booking };
}

/** Rejects a manual-payment proof under a FOR UPDATE lock, freeing the slot. */
export async function rejectManualPayment(
  bookingId: string,
  adminUserId: string,
  reason: string,
  ipHash: string,
) {
  return withTransaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1)
      .for('update');
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found');
    }
    if (booking.status !== 'payment_pending_review') {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        'Booking is not awaiting manual payment review',
      );
    }

    const [updated] = await tx
      .update(bookings)
      .set({ status: 'expired', manualRejectionReason: reason, updatedAt: new Date() })
      .where(eq(bookings.id, bookingId))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: 'booking.manual_payment_rejected',
      targetType: 'booking',
      targetId: bookingId,
      metadata: { bookingCode: booking.bookingCode, reason },
      ipHash,
    });

    const [customer] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, booking.customerId))
      .limit(1);
    await createNotification(tx, {
      userId: booking.customerId,
      type: 'booking.manual_payment_rejected',
      title: 'Payment proof rejected',
      body: `Your payment proof for booking ${booking.bookingCode} was rejected: ${reason}`,
      metadata: { bookingId, bookingCode: booking.bookingCode, reason },
      sendEmailTo: customer?.email,
    });

    return { booking: updated };
  });
}

export async function listAdminDisputes(
  adminUserId: string,
  ipHash: string,
  status?: DisputeStatus,
) {
  const disputesList = await listDisputes(
    status && DISPUTE_STATUSES.includes(status) ? { status } : undefined,
  );
  await auditAdminRead(adminUserId, 'admin.disputes_viewed', ipHash, {
    status: status ?? null,
    count: disputesList.length,
  });
  return { disputes: disputesList };
}

export async function resolveDisputeAsAdmin(
  disputeId: string,
  adminUserId: string,
  input: ResolveDisputeInput,
  ipHash: string,
) {
  return resolveDispute(disputeId, adminUserId, input, ipHash);
}

export async function writeoffDisputeAsAdmin(
  disputeId: string,
  adminUserId: string,
  input: DisputeWriteoffInput,
  ipHash: string,
) {
  return writeoffDisputeDeficit(disputeId, adminUserId, input, ipHash);
}

export async function getAdminPayouts(adminUserId: string, ipHash: string) {
  const overview = await listAdminPayouts();
  await auditAdminRead(adminUserId, 'admin.payouts_viewed', ipHash, {
    eligibleCount: overview.eligibleProviders.length,
  });
  return overview;
}

export async function disbursePayoutAsAdmin(
  adminUserId: string,
  input: DisbursePayoutInput,
  ipHash: string,
) {
  return disburseProviderPayout(adminUserId, input, ipHash);
}

export async function exportPayoutsCsvAsAdmin(adminUserId: string, ipHash: string) {
  const csv = await exportAdminPayoutsBatchCsv();
  await auditAdminRead(adminUserId, 'admin.payouts_exported', ipHash);
  return csv;
}

export async function getAdminLedger(adminUserId: string, ipHash: string) {
  const [balance, transactions] = await Promise.all([
    verifyGlobalLedgerBalance(db),
    listRecentLedgerTransactions(db, 100),
  ]);
  await auditAdminRead(adminUserId, 'admin.ledger_viewed', ipHash, {
    isBalanced: balance.isBalanced,
  });
  return { balance, transactions };
}

export async function listAdminWebhookEvents(
  adminUserId: string,
  ipHash: string,
  filters: ListWebhookEventsFilters,
) {
  const result = await listWebhookEvents(filters);
  await auditAdminRead(adminUserId, 'admin.webhooks_viewed', ipHash, {
    status: filters.status ?? null,
    provider: filters.provider ?? null,
  });
  return result;
}

export async function replayWebhookAsAdmin(
  webhookEventId: string,
  adminUserId: string,
  ipHash: string,
) {
  return replayWebhookEvent(webhookEventId, adminUserId, ipHash);
}

/** Newest-first, paginated view of the append-only audit trail. */
export async function listAuditLogs(
  adminUserId: string,
  ipHash: string,
  query: Pagination,
) {
  const { page, limit } = paginationOf(query);
  const [totalRow] = await db.select({ value: count() }).from(auditLogs);
  const data = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(limit)
    .offset((page - 1) * limit);

  await auditAdminRead(adminUserId, 'admin.audit_logs_viewed', ipHash, { page, limit });

  return { data, meta: { page, limit, total: totalRow?.value ?? 0 } };
}

/**
 * Immediate Free downgrade used when a provider subscription is canceled by
 * the payment provider. Keeps the ledger untouched and enforces the Free
 * active-listing cap just like the subscription sweeper.
 */
async function downgradeCanceledSubscriptionToFree(providerId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(providerSubscriptions)
      .where(eq(providerSubscriptions.providerId, providerId))
      .limit(1)
      .for('update');
    if (!sub || sub.plan === 'free') return;

    const now = new Date();
    await tx
      .update(providerSubscriptions)
      .set({
        plan: 'free',
        scheduledPlan: null,
        status: 'canceled',
        gracePeriodEndsAt: null,
        updatedAt: now,
      })
      .where(eq(providerSubscriptions.id, sub.id));
    await tx
      .update(providerProfiles)
      .set({ planTier: 'free', updatedAt: now })
      .where(eq(providerProfiles.userId, providerId));

    const paused = await enforceActiveListingCap(
      tx,
      providerId,
      MAX_ACTIVE_SERVICES_BY_PLAN.free,
    );

    await writeAuditLog(tx, {
      actorUserId: null,
      action: 'subscription.canceled_downgrade',
      targetType: 'provider_subscription',
      targetId: sub.id,
      metadata: {
        reason: 'subscription.canceled_webhook',
        pausedCount: paused.length,
        pausedServiceIds: paused.map((service) => service.id),
      },
    });

    await createNotification(tx, {
      userId: providerId,
      type: 'subscription_grace_expired',
      title: 'Subscription canceled — downgraded to Free',
      body: 'Your Pro subscription was canceled and your account is now on the Free plan.',
      metadata: {
        subscriptionId: sub.id,
        pausedCount: paused.length,
        pausedServices: paused,
      },
    });
  });
}

const SUBSCRIPTION_WEBHOOK_EVENT_TYPES: readonly SubscriptionWebhookEventType[] = [
  'subscription.renewed',
  'subscription.renewal_failed',
  'subscription.canceled',
];

/** Shared handler registered by both the API process and the BullMQ worker. */
export async function handleSubscriptionWebhookEvent(ctx: SubscriptionWebhookContext): Promise<void> {
  if (!SUBSCRIPTION_WEBHOOK_EVENT_TYPES.includes(ctx.eventType)) return;
  if (!ctx.providerId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Missing providerId in subscription webhook');
  }

  switch (ctx.eventType) {
    case 'subscription.renewal_failed':
      await handleSubscriptionRenewalFailed(ctx.providerId);
      return;
    case 'subscription.renewed':
      await updatePaymentMethodAndRecover(ctx.providerId);
      return;
    case 'subscription.canceled':
      await downgradeCanceledSubscriptionToFree(ctx.providerId);
      return;
  }
}
