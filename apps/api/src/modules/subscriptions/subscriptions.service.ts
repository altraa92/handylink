import { FEE_BPS_BY_PLAN, MAX_ACTIVE_SERVICES_BY_PLAN } from '@handylink/shared';
import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, withTransaction, type Tx } from '../../db/index.js';
import { providerSubscriptions } from '../../db/schema/payouts.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { users } from '../../db/schema/users.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { postSubscriptionPayment } from '../ledger/ledger.service.js';
import { enforceActiveListingCap } from '../listings/listings.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getPaymentProvider } from '../payments/index.js';
import type { PaymentProvider } from '../payments/provider.interface.js';

export const PERIOD_DAYS = 30;
export const PERIOD_SECONDS = PERIOD_DAYS * 86400;
export const GRACE_DAYS = 7;

export type SubscriptionRecord = typeof providerSubscriptions.$inferSelect;

export interface ProviderSubscriptionView {
  subscription: SubscriptionRecord;
  planTier: 'free' | 'pro';
  feeBps: number;
  maxActiveServices: number;
  proPlanPriceMinor: number;
}

export interface SweepSubscriptionsResult {
  periodEndDowngradedIds: string[];
  graceReminderSentIds: string[];
  graceExpiredDowngradedIds: string[];
}

async function ensureSubscriptionRow(
  executor: Tx | typeof db,
  providerId: string,
): Promise<SubscriptionRecord> {
  const [existing] = await executor
    .select()
    .from(providerSubscriptions)
    .where(eq(providerSubscriptions.providerId, providerId))
    .limit(1);

  if (existing) {
    return existing;
  }

  const defaultProvider = getPaymentProvider().name;
  await executor
    .insert(providerSubscriptions)
    .values({
      providerId,
      plan: 'free',
      status: 'active',
      paymentProvider: defaultProvider,
    })
    .onConflictDoNothing();

  const [created] = await executor
    .select()
    .from(providerSubscriptions)
    .where(eq(providerSubscriptions.providerId, providerId))
    .limit(1);

  if (!created) {
    throw new AppError(404, 'NOT_FOUND', 'Provider subscription not found');
  }
  return created;
}

async function lockSubscriptionForUpdate(
  tx: Tx,
  providerId: string,
): Promise<SubscriptionRecord> {
  await ensureSubscriptionRow(tx, providerId);
  await tx.execute(
    sql`SELECT id FROM provider_subscriptions WHERE provider_id = ${providerId} FOR UPDATE`,
  );
  const [sub] = await tx
    .select()
    .from(providerSubscriptions)
    .where(eq(providerSubscriptions.providerId, providerId))
    .limit(1);

  if (!sub) {
    throw new AppError(404, 'NOT_FOUND', 'Provider subscription not found');
  }
  return sub;
}

/**
 * Returns the provider's subscription record and derived plan entitlements,
 * creating a default Free active row if none exists yet.
 */
export async function getProviderSubscription(
  providerId: string,
): Promise<ProviderSubscriptionView> {
  const subscription = await ensureSubscriptionRow(db, providerId);
  const plan = subscription.plan;
  return {
    subscription,
    planTier: plan,
    feeBps: FEE_BPS_BY_PLAN[plan],
    maxActiveServices: MAX_ACTIVE_SERVICES_BY_PLAN[plan],
    proPlanPriceMinor: env.PRO_PLAN_PRICE_MINOR,
  };
}

/**
 * Immediately upgrades a provider to Pro with prorated billing for the remaining
 * cycle (or a full 30-day cycle if starting fresh).
 */
export async function upgradeToPro(
  providerId: string,
  ipHash?: string,
  opts?: { now?: Date; remainingSecondsOverride?: number; paymentProvider?: PaymentProvider },
): Promise<{ subscription: SubscriptionRecord; proratedAmountMinor: number }> {
  return withTransaction(async (tx) => {
    await tx.execute(
      sql`SELECT user_id FROM provider_profiles WHERE user_id = ${providerId} FOR UPDATE`,
    );

    const [user] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, providerId))
      .limit(1);

    if (!user) {
      throw new AppError(404, 'NOT_FOUND', 'Provider user not found');
    }

    const existing = await lockSubscriptionForUpdate(tx, providerId);

    const now = opts?.now ?? new Date();
    const periodEnd =
      existing.currentPeriodEnd && existing.currentPeriodEnd > now
        ? existing.currentPeriodEnd
        : new Date(now.getTime() + PERIOD_SECONDS * 1000);

    const remainingSeconds =
      opts?.remainingSecondsOverride ??
      Math.min(
        PERIOD_SECONDS,
        Math.max(0, Math.round((periodEnd.getTime() - now.getTime()) / 1000)),
      );

    const provider = opts?.paymentProvider ?? getPaymentProvider();
    const subRes = await provider.upgradeSubscription({
      providerId,
      email: user.email,
      planPriceMinor: env.PRO_PLAN_PRICE_MINOR,
      remainingSeconds,
      periodSeconds: PERIOD_SECONDS,
      idempotencyKey: `sub_up:${providerId}:${now.getTime()}`,
    });

    const [subscription] = await tx
      .update(providerSubscriptions)
      .set({
        plan: 'pro',
        scheduledPlan: null,
        status: 'active',
        paymentProvider: provider.name,
        externalSubscriptionId: subRes.externalSubscriptionId,
        currentPeriodStart: existing.currentPeriodStart ?? now,
        currentPeriodEnd: periodEnd,
        gracePeriodEndsAt: null,
        graceRemindersSent: 0,
        updatedAt: now,
      })
      .where(eq(providerSubscriptions.id, existing.id))
      .returning();

    await tx
      .update(providerProfiles)
      .set({ planTier: 'pro', updatedAt: now })
      .where(eq(providerProfiles.userId, providerId));

    if (subRes.proratedAmountMinor > 0) {
      await postSubscriptionPayment(tx, {
        subscriptionId: subscription.id,
        amountMinor: subRes.proratedAmountMinor,
        periodKey: `upgrade-${now.toISOString()}`,
      });
    }

    await writeAuditLog(tx, {
      actorUserId: providerId,
      action: 'subscription.upgraded',
      targetType: 'provider_subscription',
      targetId: subscription.id,
      metadata: {
        plan: 'pro',
        proratedAmountMinor: subRes.proratedAmountMinor,
        paymentProvider: provider.name,
      },
      ipHash,
    });

    await createNotification(tx, {
      userId: providerId,
      type: 'subscription_upgraded',
      title: 'Upgraded to Pro plan',
      body: 'Your HandyLink Pro subscription is active with a 5% platform fee and up to 25 active services.',
      metadata: {
        subscriptionId: subscription.id,
        proratedAmountMinor: subRes.proratedAmountMinor,
      },
    });

    return { subscription, proratedAmountMinor: subRes.proratedAmountMinor };
  });
}

/**
 * Schedules a 1-click downgrade to Free at the end of the current billing period.
 * Pro benefits remain active until `currentPeriodEnd`.
 */
export async function scheduleDowngradeToFree(
  providerId: string,
  ipHash?: string,
  opts?: { paymentProvider?: PaymentProvider },
): Promise<{ subscription: SubscriptionRecord }> {
  return withTransaction(async (tx) => {
    const sub = await lockSubscriptionForUpdate(tx, providerId);
    if (sub.plan !== 'pro') {
      throw new AppError(
        400,
        'INVALID_STATE_TRANSITION',
        'Only an active Pro subscription can be downgraded to Free',
      );
    }

    const provider = opts?.paymentProvider ?? getPaymentProvider(sub.paymentProvider);
    await provider.downgradeSubscriptionAtPeriodEnd({
      providerId,
      externalSubscriptionId: sub.externalSubscriptionId,
      currentPeriodEnd: sub.currentPeriodEnd ?? new Date(),
    });

    const now = new Date();
    const [subscription] = await tx
      .update(providerSubscriptions)
      .set({
        scheduledPlan: 'free',
        updatedAt: now,
      })
      .where(eq(providerSubscriptions.id, sub.id))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: providerId,
      action: 'subscription.downgrade_scheduled',
      targetType: 'provider_subscription',
      targetId: subscription.id,
      metadata: {
        scheduledPlan: 'free',
        effectiveAt: subscription.currentPeriodEnd?.toISOString() ?? null,
      },
      ipHash,
    });

    await createNotification(tx, {
      userId: providerId,
      type: 'subscription_downgrade_scheduled',
      title: 'Downgrade to Free scheduled',
      body: 'Your Pro benefits remain active until the end of your current billing period.',
      metadata: {
        subscriptionId: subscription.id,
        currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      },
    });

    return { subscription };
  });
}

/**
 * Transitions a Pro subscription into the 7-day failed-renewal grace period
 * and sends the Day 0 reminder notification + email.
 */
export async function handleSubscriptionRenewalFailed(
  providerId: string,
  now = new Date(),
): Promise<{ subscription: SubscriptionRecord }> {
  return withTransaction(async (tx) => {
    const sub = await lockSubscriptionForUpdate(tx, providerId);
    if (sub.plan !== 'pro') {
      throw new AppError(
        400,
        'INVALID_STATE_TRANSITION',
        'Only Pro subscriptions can enter the failed-renewal grace period',
      );
    }

    const [user] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, providerId))
      .limit(1);

    const gracePeriodEndsAt = new Date(now.getTime() + GRACE_DAYS * 86400 * 1000);

    const [subscription] = await tx
      .update(providerSubscriptions)
      .set({
        status: 'past_due',
        gracePeriodEndsAt,
        graceRemindersSent: 1,
        updatedAt: now,
      })
      .where(eq(providerSubscriptions.id, sub.id))
      .returning();

    await createNotification(tx, {
      userId: providerId,
      type: 'subscription_renewal_failed',
      title: 'Pro renewal failed — 7-day grace period started',
      body: `We could not renew your Pro subscription. Please update your payment method within ${GRACE_DAYS} days to keep your Pro benefits and active listings.`,
      metadata: {
        subscriptionId: subscription.id,
        gracePeriodEndsAt: gracePeriodEndsAt.toISOString(),
        reminderDay: 0,
      },
      sendEmailTo: user?.email,
    });

    await writeAuditLog(tx, {
      actorUserId: providerId,
      action: 'subscription.renewal_failed',
      targetType: 'provider_subscription',
      targetId: subscription.id,
      metadata: {
        gracePeriodEndsAt: gracePeriodEndsAt.toISOString(),
        graceRemindersSent: 1,
      },
    });

    return { subscription };
  });
}

/**
 * Updates the provider's payment method and, if currently in `past_due` within
 * the 7-day grace period, recovers the Pro subscription immediately.
 */
export async function updatePaymentMethodAndRecover(
  providerId: string,
  ipHash?: string,
  now = new Date(),
): Promise<{ subscription: SubscriptionRecord; recovered: boolean }> {
  return withTransaction(async (tx) => {
    const sub = await lockSubscriptionForUpdate(tx, providerId);
    const wasPastDue = sub.status === 'past_due';

    if (!wasPastDue) {
      return { subscription: sub, recovered: false };
    }

    if (sub.gracePeriodEndsAt && sub.gracePeriodEndsAt <= now) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        'The 7-day grace period has already expired',
      );
    }

    const nextPeriodEnd = new Date(now.getTime() + PERIOD_SECONDS * 1000);
    const [subscription] = await tx
      .update(providerSubscriptions)
      .set({
        status: 'active',
        gracePeriodEndsAt: null,
        graceRemindersSent: 0,
        currentPeriodStart: now,
        currentPeriodEnd: nextPeriodEnd,
        updatedAt: now,
      })
      .where(eq(providerSubscriptions.id, sub.id))
      .returning();

    await tx
      .update(providerProfiles)
      .set({ planTier: 'pro', updatedAt: now })
      .where(eq(providerProfiles.userId, providerId));

    await postSubscriptionPayment(tx, {
      subscriptionId: subscription.id,
      amountMinor: env.PRO_PLAN_PRICE_MINOR,
      periodKey: `recover-${now.toISOString()}`,
    });

    await writeAuditLog(tx, {
      actorUserId: providerId,
      action: 'subscription.recovered',
      targetType: 'provider_subscription',
      targetId: subscription.id,
      metadata: {
        amountMinor: env.PRO_PLAN_PRICE_MINOR,
        currentPeriodEnd: nextPeriodEnd.toISOString(),
      },
      ipHash,
    });

    await createNotification(tx, {
      userId: providerId,
      type: 'subscription_recovered',
      title: 'Pro subscription recovered',
      body: 'Your payment method was updated and your Pro subscription is active again.',
      metadata: {
        subscriptionId: subscription.id,
        currentPeriodEnd: nextPeriodEnd.toISOString(),
      },
    });

    return { subscription, recovered: true };
  });
}

function formatPausedServicesNotice(paused: Array<{ id: string; title: string }>): string {
  if (paused.length === 0) return '';
  const titles = paused.map((s) => s.title).join(', ');
  return ` ${paused.length} excess active service(s) were paused to match the Free plan limit (${MAX_ACTIVE_SERVICES_BY_PLAN.free}): ${titles}.`;
}

/**
 * Background sweeper for scheduled period-end downgrades, Day 3 / Day 6 grace
 * reminders, and Day 7+ expired-grace downgrades with active listing cap enforcement.
 */
export async function sweepSubscriptions(
  now = new Date(),
): Promise<SweepSubscriptionsResult> {
  const periodEndDowngradedIds: string[] = [];
  const graceReminderSentIds: string[] = [];
  const graceExpiredDowngradedIds: string[] = [];

  // 1. Scheduled period-end downgrades
  const scheduledCandidates = await db
    .select({ id: providerSubscriptions.id, providerId: providerSubscriptions.providerId })
    .from(providerSubscriptions)
    .where(
      and(
        eq(providerSubscriptions.plan, 'pro'),
        eq(providerSubscriptions.scheduledPlan, 'free'),
        lte(providerSubscriptions.currentPeriodEnd, now),
      ),
    );

  for (const candidate of scheduledCandidates) {
    const processed = await withTransaction(async (tx) => {
      const sub = await lockSubscriptionForUpdate(tx, candidate.providerId);
      if (
        sub.plan !== 'pro' ||
        sub.scheduledPlan !== 'free' ||
        !sub.currentPeriodEnd ||
        sub.currentPeriodEnd > now
      ) {
        return false;
      }

      await tx
        .update(providerSubscriptions)
        .set({
          plan: 'free',
          scheduledPlan: null,
          updatedAt: now,
        })
        .where(eq(providerSubscriptions.id, sub.id));

      await tx
        .update(providerProfiles)
        .set({ planTier: 'free', updatedAt: now })
        .where(eq(providerProfiles.userId, sub.providerId));

      const paused = await enforceActiveListingCap(
        tx,
        sub.providerId,
        MAX_ACTIVE_SERVICES_BY_PLAN.free,
      );

      await createNotification(tx, {
        userId: sub.providerId,
        type: 'subscription_downgraded',
        title: 'Subscription downgraded to Free',
        body: `Your Pro billing period ended and your account is now on the Free plan.${formatPausedServicesNotice(paused)}`,
        metadata: {
          subscriptionId: sub.id,
          pausedCount: paused.length,
          pausedServices: paused,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: sub.providerId,
        action: 'subscription.downgraded',
        targetType: 'provider_subscription',
        targetId: sub.id,
        metadata: {
          reason: 'scheduled_period_end',
          pausedCount: paused.length,
          pausedServiceIds: paused.map((p) => p.id),
        },
      });

      return true;
    });

    if (processed) {
      periodEndDowngradedIds.push(candidate.providerId);
    }
  }

  // 2. Day 3 & Day 6 grace reminders
  const reminderCandidates = await db
    .select({ id: providerSubscriptions.id, providerId: providerSubscriptions.providerId })
    .from(providerSubscriptions)
    .where(
      and(
        eq(providerSubscriptions.status, 'past_due'),
        gt(providerSubscriptions.gracePeriodEndsAt, now),
      ),
    );

  for (const candidate of reminderCandidates) {
    const sent = await withTransaction(async (tx) => {
      const sub = await lockSubscriptionForUpdate(tx, candidate.providerId);
      if (sub.status !== 'past_due' || !sub.gracePeriodEndsAt || sub.gracePeriodEndsAt <= now) {
        return false;
      }

      const daysRemaining = (sub.gracePeriodEndsAt.getTime() - now.getTime()) / (86400 * 1000);
      const daysElapsed = GRACE_DAYS - daysRemaining;

      const [user] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, sub.providerId))
        .limit(1);

      if (daysElapsed >= 6 && sub.graceRemindersSent < 3) {
        await tx
          .update(providerSubscriptions)
          .set({ graceRemindersSent: 3, updatedAt: now })
          .where(eq(providerSubscriptions.id, sub.id));

        await createNotification(tx, {
          userId: sub.providerId,
          type: 'subscription_grace_final_warning',
          title: 'Final warning: Pro subscription expires tomorrow',
          body: 'Update your payment method today to avoid automatic downgrade to Free and deactivation of excess services.',
          metadata: {
            subscriptionId: sub.id,
            reminderDay: 6,
            gracePeriodEndsAt: sub.gracePeriodEndsAt.toISOString(),
          },
          sendEmailTo: user?.email,
        });
        return true;
      }

      if (daysElapsed >= 3 && sub.graceRemindersSent < 2) {
        await tx
          .update(providerSubscriptions)
          .set({ graceRemindersSent: 2, updatedAt: now })
          .where(eq(providerSubscriptions.id, sub.id));

        await createNotification(tx, {
          userId: sub.providerId,
          type: 'subscription_grace_reminder',
          title: 'Reminder: Update payment method for your Pro plan',
          body: 'Your Pro renewal is still past due. Update your payment method before the 7-day grace period ends.',
          metadata: {
            subscriptionId: sub.id,
            reminderDay: 3,
            gracePeriodEndsAt: sub.gracePeriodEndsAt.toISOString(),
          },
          sendEmailTo: user?.email,
        });
        return true;
      }

      return false;
    });

    if (sent) {
      graceReminderSentIds.push(candidate.providerId);
    }
  }

  // 3. Expired grace period (Day 7+)
  const expiredCandidates = await db
    .select({ id: providerSubscriptions.id, providerId: providerSubscriptions.providerId })
    .from(providerSubscriptions)
    .where(
      and(
        eq(providerSubscriptions.status, 'past_due'),
        lte(providerSubscriptions.gracePeriodEndsAt, now),
      ),
    );

  for (const candidate of expiredCandidates) {
    const expired = await withTransaction(async (tx) => {
      const sub = await lockSubscriptionForUpdate(tx, candidate.providerId);
      if (sub.status !== 'past_due' || !sub.gracePeriodEndsAt || sub.gracePeriodEndsAt > now) {
        return false;
      }

      await tx
        .update(providerSubscriptions)
        .set({
          plan: 'free',
          status: 'canceled',
          scheduledPlan: null,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .where(eq(providerSubscriptions.id, sub.id));

      await tx
        .update(providerProfiles)
        .set({ planTier: 'free', updatedAt: now })
        .where(eq(providerProfiles.userId, sub.providerId));

      const paused = await enforceActiveListingCap(
        tx,
        sub.providerId,
        MAX_ACTIVE_SERVICES_BY_PLAN.free,
      );

      await createNotification(tx, {
        userId: sub.providerId,
        type: 'subscription_grace_expired',
        title: 'Pro subscription canceled — downgraded to Free',
        body: `Your 7-day grace period expired and your account was downgraded to the Free plan.${formatPausedServicesNotice(paused)}`,
        metadata: {
          subscriptionId: sub.id,
          pausedCount: paused.length,
          pausedServices: paused,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: sub.providerId,
        action: 'subscription.grace_expired_downgrade',
        targetType: 'provider_subscription',
        targetId: sub.id,
        metadata: {
          pausedCount: paused.length,
          pausedServiceIds: paused.map((p) => p.id),
        },
      });

      return true;
    });

    if (expired) {
      graceExpiredDowngradedIds.push(candidate.providerId);
    }
  }

  return {
    periodEndDowngradedIds,
    graceReminderSentIds,
    graceExpiredDowngradedIds,
  };
}
