import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

describe('T13 — Provider Subscriptions: Prorated Upgrade, Period-End Downgrade, 7-Day Grace & Listing Cap', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    const { subscriptionsRoutes } = await import('../src/modules/subscriptions/index.js');
    app = await buildApp({ logger: false });
    await app.register(subscriptionsRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    if (app) await app.close();
    await closeTestResources();
  });

  async function seedProviderAndCustomer(tag: string) {
    const pool = getTestPool();
    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: `sub-prov-${tag}@example.com`,
        password: 'StrongPassword123!',
        fullName: `Sub Prov ${tag}`,
        role: 'provider',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const provId = provReg.json().user.id as string;
    const provToken = provReg.json().accessToken as string;

    const custReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: `sub-cust-${tag}@example.com`,
        password: 'StrongPassword123!',
        fullName: `Sub Cust ${tag}`,
        role: 'customer',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const custToken = custReg.json().accessToken as string;

    await pool.query(`UPDATE provider_profiles SET kyc_status = 'approved' WHERE user_id = $1`, [
      provId,
    ]);
    await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/availability',
      headers: { authorization: `Bearer ${provToken}` },
      payload: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        dayOfWeek: d,
        startMinute: 0,
        endMinute: 1440,
      })),
    });

    return { provId, provToken, custToken };
  }

  it('Scenario 1 & 2: immediate prorated upgrade (5% fee on new bookings, existing stay 10%) & period-end downgrade with listing cap enforcement', async () => {
    const pool = getTestPool();
    const { db } = await import('../src/db/index.js');
    const { verifyGlobalLedgerBalance } = await import('../src/modules/ledger/ledger.service.js');
    const { upgradeToPro, sweepSubscriptions } = await import(
      '../src/modules/subscriptions/subscriptions.service.js'
    );

    const { provId, provToken, custToken } = await seedProviderAndCustomer('s1');

    // Create 1 service & 1 booking while Free -> snapshots 1000 bps (10%)
    const svc1 = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        category: 'cleaning',
        title: 'Service 1',
        description: 'Cleaning service number one.',
        priceMinor: 10000,
        durationMinutes: 60,
      },
    });
    const svc1Id = svc1.json().service.id as string;

    const slot1 = new Date(Date.now() + 72 * 3600 * 1000);
    slot1.setUTCMinutes(0, 0, 0);
    const bFree = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId: svc1Id,
        startsAtUtc: slot1.toISOString(),
        customerTimezone: 'UTC',
        tosVersion: '2026-01',
      },
    });
    expect(bFree.statusCode).toBe(201);
    expect(bFree.json().booking.platformFeeBps).toBe(1000);

    // Mid-cycle prorated upgrade (15 of 30 days remaining -> $14.50 = 1450 minor)
    const up = await upgradeToPro(provId, 'iphash', { remainingSecondsOverride: 15 * 86400 });
    expect(up.proratedAmountMinor).toBe(1450);
    expect(up.subscription.plan).toBe('pro');

    // Booking ledger stays Delta = 0, subscription revenue = 1450
    const bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.subscriptionRevenueMinor).toBe(1450);

    // New booking snapshots 500 bps (5%), while existing Free booking retains 1000 bps!
    const slot2 = new Date(slot1.getTime() + 3 * 3600 * 1000);
    const bPro = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId: svc1Id,
        startsAtUtc: slot2.toISOString(),
        customerTimezone: 'UTC',
        tosVersion: '2026-01',
      },
    });
    expect(bPro.statusCode).toBe(201);
    expect(bPro.json().booking.platformFeeBps).toBe(500);

    const oldBooking = await pool.query<{ platform_fee_bps: number }>(
      `SELECT platform_fee_bps FROM bookings WHERE id = $1`,
      [bFree.json().booking.id],
    );
    expect(oldBooking.rows[0].platform_fee_bps).toBe(1000);

    // Create 4 more active services (total 5 active while Pro)
    for (let i = 2; i <= 5; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/provider/services',
        headers: { authorization: `Bearer ${provToken}` },
        payload: {
          category: 'cleaning',
          title: `Service ${i}`,
          description: `Cleaning service number ${i}.`,
          priceMinor: 10000,
          durationMinutes: 60,
        },
      });
      expect(r.statusCode).toBe(201);
    }

    // 1-click downgrade schedules free at period end (remains Pro until period end!)
    const downRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/downgrade',
      headers: { authorization: `Bearer ${provToken}` },
    });
    expect(downRes.statusCode).toBe(200);
    expect(downRes.json().subscription.plan).toBe('pro');
    expect(downRes.json().subscription.scheduledPlan).toBe('free');

    // Sweep AFTER currentPeriodEnd -> drops to Free & deactivates excess active services (5 -> 3)!
    const future = new Date(Date.now() + 35 * 86400 * 1000);
    const sweepRes = await sweepSubscriptions(future);
    expect(sweepRes.periodEndDowngradedIds).toContain(provId);

    const activeServices = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM services WHERE provider_id = $1 AND is_active = true`,
      [provId],
    );
    expect(Number(activeServices.rows[0].cnt)).toBe(3);

    const profTier = await pool.query<{ plan_tier: string }>(
      `SELECT plan_tier FROM provider_profiles WHERE user_id = $1`,
      [provId],
    );
    expect(profTier.rows[0].plan_tier).toBe('free');
  });

  it('Scenario 3 & 4: 7-day failed-renewal grace period with Day 0/3/6 reminders, mid-grace recovery, and Day 7 automatic drop', async () => {
    const pool = getTestPool();
    const { sweepSubscriptions } = await import(
      '../src/modules/subscriptions/subscriptions.service.js'
    );

    // Provider A: fails renewal -> Day 3 reminder -> recovers before Day 7
    const a = await seedProviderAndCustomer('recover');
    await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/upgrade',
      headers: { authorization: `Bearer ${a.provToken}` },
    });
    const simA = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/simulate-renewal-failure',
      headers: { authorization: `Bearer ${a.provToken}` },
    });
    expect(simA.statusCode).toBe(200);
    expect(simA.json().subscription.status).toBe('past_due');
    expect(simA.json().subscription.graceRemindersSent).toBe(1);

    // Day 3.5 -> Day 3 reminder sent
    await sweepSubscriptions(new Date(Date.now() + 3.5 * 86400 * 1000));
    const midA = await pool.query<{ grace_reminders_sent: number; plan: string }>(
      `SELECT grace_reminders_sent, plan FROM provider_subscriptions WHERE provider_id = $1`,
      [a.provId],
    );
    expect(midA.rows[0].grace_reminders_sent).toBe(2);
    expect(midA.rows[0].plan).toBe('pro');

    // Recover before Day 7 via update-payment-method
    const recA = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/update-payment-method',
      headers: { authorization: `Bearer ${a.provToken}` },
    });
    expect(recA.statusCode).toBe(200);
    expect(recA.json().subscription.status).toBe('active');
    expect(recA.json().subscription.gracePeriodEndsAt).toBeNull();
    expect(recA.json().subscription.plan).toBe('pro');

    // Provider B: fails renewal -> Day 6 final warning -> Day 7+ auto-drops to Free + caps active services at 3
    const b = await seedProviderAndCustomer('expire');
    await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/upgrade',
      headers: { authorization: `Bearer ${b.provToken}` },
    });
    for (let i = 1; i <= 4; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/provider/services',
        headers: { authorization: `Bearer ${b.provToken}` },
        payload: {
          category: 'tutoring',
          title: `Tutoring ${i}`,
          description: `Math tutoring tier ${i}.`,
          priceMinor: 5000,
          durationMinutes: 60,
        },
      });
    }
    await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/simulate-renewal-failure',
      headers: { authorization: `Bearer ${b.provToken}` },
    });

    await sweepSubscriptions(new Date(Date.now() + 6.5 * 86400 * 1000));
    const day6B = await pool.query<{ grace_reminders_sent: number }>(
      `SELECT grace_reminders_sent FROM provider_subscriptions WHERE provider_id = $1`,
      [b.provId],
    );
    expect(day6B.rows[0].grace_reminders_sent).toBe(3);

    const dropRes = await sweepSubscriptions(new Date(Date.now() + 7.5 * 86400 * 1000));
    expect(dropRes.graceExpiredDowngradedIds).toContain(b.provId);

    const finalB = await pool.query<{ plan: string; status: string }>(
      `SELECT plan, status FROM provider_subscriptions WHERE provider_id = $1`,
      [b.provId],
    );
    expect(finalB.rows[0]).toEqual({ plan: 'free', status: 'canceled' });

    const activeB = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM services WHERE provider_id = $1 AND is_active = true`,
      [b.provId],
    );
    expect(Number(activeB.rows[0].cnt)).toBe(3);
  });
});
