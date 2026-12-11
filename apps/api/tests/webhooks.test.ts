import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

describe('T10 — Webhooks: Raw-Body HMAC, 10x Replay Idempotency, Dead-Letter, Replay & Orphaned Payment', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    const { webhooksRoutes } = await import('../src/modules/webhooks/index.js');
    app = await buildApp({ logger: false });
    await app.register(webhooksRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    if (app) await app.close();
    const { closeQueues } = await import('../src/lib/queue.js');
    await closeQueues();
    await closeTestResources();
  });

  async function seedHeldBooking(status: 'held' | 'expired' = 'held', code = 'HL-WH001') {
    const pool = getTestPool();
    const prov = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ($1, 'provider', 'WH Provider', 'UTC', true) RETURNING id`,
      [`wh-prov-${code}@example.com`],
    );
    const cust = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ($1, 'customer', 'WH Customer', 'UTC', true) RETURNING id`,
      [`wh-cust-${code}@example.com`],
    );
    await pool.query(
      `INSERT INTO provider_profiles (user_id, kyc_status) VALUES ($1, 'approved')`,
      [prov.rows[0].id],
    );
    const svc = await pool.query<{ id: string }>(
      `INSERT INTO services (provider_id, category, title, description, price_minor, currency, duration_minutes)
       VALUES ($1, 'cleaning', 'WH Clean', 'Webhook clean test', 10000, 'USD', 60) RETURNING id`,
      [prov.rows[0].id],
    );
    const b = await pool.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, hold_expires_at, payment_provider, external_payment_id, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '4 days', NOW() + INTERVAL '4 days 1 hour', $5, NOW() + INTERVAL '10 minutes', 'stripe', 'cs_test_wh', 'USD', 10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
      [code, cust.rows[0].id, prov.rows[0].id, svc.rows[0].id, status],
    );
    return { bookingId: b.rows[0].id, customerId: cust.rows[0].id, providerId: prov.rows[0].id };
  }

  it('rejects bad HMAC signatures (400) and handles 10x webhook replay with zero duplicate ledger entries', async () => {
    const pool = getTestPool();
    const { db } = await import('../src/db/index.js');
    const { verifyGlobalLedgerBalance } = await import('../src/modules/ledger/ledger.service.js');
    const { processWebhookEvent } = await import('../src/modules/webhooks/webhooks.service.js');
    const { signManualWebhookPayload } = await import('../src/modules/payments/manual.adapter.js');

    const { bookingId } = await seedHeldBooking('held', 'HL-WH010');

    // Invalid Stripe & Manual signatures -> 400
    const badStripe = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/stripe',
      headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=invalid' },
      payload: JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed' }),
    });
    expect(badStripe.statusCode).toBe(400);

    const badManual = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/manual',
      headers: { 'content-type': 'application/json', 'x-handylink-signature': 'sha256=deadbeef' },
      payload: JSON.stringify({ id: 'man_bad', type: 'payment.succeeded' }),
    });
    expect(badManual.statusCode).toBe(400);

    // Real signed Stripe webhook delivered 10x
    const stripe = new Stripe('sk_test_dummy_1234567890');
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;
    const rawPayload = JSON.stringify({
      id: 'evt_replay_10x_001',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_wh',
          payment_intent: 'pi_test_replay_10x',
          metadata: { bookingId },
        },
      },
    });
    const sig = stripe.webhooks.generateTestHeaderString({
      payload: rawPayload,
      secret: webhookSecret,
    });

    let eventId = '';
    for (let i = 0; i < 10; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/stripe',
        headers: { 'content-type': 'application/json', 'stripe-signature': sig },
        payload: rawPayload,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.received).toBe(true);
      if (i === 0) {
        expect(body.deduplicated).toBe(false);
        eventId = body.eventId;
      } else {
        expect(body.deduplicated).toBe(true);
      }
      // Also run processor 10x to prove handler idempotency
      await processWebhookEvent(eventId);
    }

    // Exactly 1 webhook_events row, exactly 1 ledger_transactions row, booking confirmed, Delta = 0
    const whCount = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM webhook_events WHERE external_event_id = 'evt_replay_10x_001'`,
    );
    expect(Number(whCount.rows[0].cnt)).toBe(1);

    const txCount = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ledger_transactions WHERE reference_id = $1`,
      [bookingId],
    );
    expect(Number(txCount.rows[0].cnt)).toBe(1);

    const bookingRow = await pool.query<{ status: string }>(
      `SELECT status FROM bookings WHERE id = $1`,
      [bookingId],
    );
    expect(bookingRow.rows[0].status).toBe('confirmed');
    expect((await verifyGlobalLedgerBalance(db)).deltaMinor).toBe(0);

    // Manual signed webhook payment.failed keeps a held booking held for retry
    const { bookingId: heldBookingId } = await seedHeldBooking('held', 'HL-WHFAIL');
    const failBody = JSON.stringify({
      id: 'man_fail_001',
      type: 'payment.failed',
      bookingId: heldBookingId,
    });
    const failSig = signManualWebhookPayload(failBody, process.env.MANUAL_WEBHOOK_SECRET!);
    const failRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/manual',
      headers: { 'content-type': 'application/json', 'x-handylink-signature': failSig },
      payload: failBody,
    });
    expect(failRes.statusCode).toBe(200);
    await processWebhookEvent(failRes.json().eventId);
    const stillHeld = await pool.query<{ status: string }>(
      `SELECT status FROM bookings WHERE id = $1`,
      [heldBookingId],
    );
    expect(stillHeld.rows[0].status).toBe('held');
  });

  it('handles late webhook after hold expiry (orphaned_payment + auto-refund) and dead-letter -> admin replay', async () => {
    const pool = getTestPool();
    const { db } = await import('../src/db/index.js');
    const { verifyGlobalLedgerBalance } = await import('../src/modules/ledger/ledger.service.js');
    const { processWebhookEvent, replayWebhookEvent } = await import(
      '../src/modules/webhooks/webhooks.service.js'
    );
    const { signManualWebhookPayload } = await import('../src/modules/payments/manual.adapter.js');

    // 1. Late payment.succeeded after hold expired -> orphaned_payment + auto-refund (NOT confirmed!)
    const { bookingId: expiredId } = await seedHeldBooking('expired', 'HL-WHORPH');
    const orphanBody = JSON.stringify({
      id: 'man_orphan_001',
      type: 'payment.succeeded',
      bookingId: expiredId,
      externalPaymentId: 'MAN-ORPH-1',
    });
    const orphanSig = signManualWebhookPayload(orphanBody, process.env.MANUAL_WEBHOOK_SECRET!);
    const orphanRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/manual',
      headers: { 'content-type': 'application/json', 'x-handylink-signature': orphanSig },
      payload: orphanBody,
    });
    expect(orphanRes.statusCode).toBe(200);
    await processWebhookEvent(orphanRes.json().eventId);

    const orphRow = await pool.query<{ status: string }>(
      `SELECT status FROM bookings WHERE id = $1`,
      [expiredId],
    );
    expect(orphRow.rows[0].status).toBe('orphaned_payment');
    const bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.refundsPaidMinor).toBe(10000);

    // 2. Dead-letter after 5 failed attempts, then Admin Replay succeeds + writes audit_logs
    const { bookingId: dlBookingId } = await seedHeldBooking('held', 'HL-WHDL01');
    const dlBody = JSON.stringify({
      id: 'man_dl_001',
      type: 'payment.succeeded',
      bookingId: dlBookingId,
      externalPaymentId: 'MAN-DL-1',
    });
    const dlSig = signManualWebhookPayload(dlBody, process.env.MANUAL_WEBHOOK_SECRET!);
    const dlRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/manual',
      headers: { 'content-type': 'application/json', 'x-handylink-signature': dlSig },
      payload: dlBody,
    });
    const dlEventId = dlRes.json().eventId as string;

    for (let attempt = 1; attempt <= 5; attempt++) {
      await processWebhookEvent(dlEventId, { simulateError: new Error(`Transient error ${attempt}`) });
    }
    const dlRow = await pool.query<{ status: string; attempts: number }>(
      `SELECT status, attempts FROM webhook_events WHERE id = $1`,
      [dlEventId],
    );
    expect(dlRow.rows[0].status).toBe('dead_lettered');
    expect(dlRow.rows[0].attempts).toBe(5);

    const admin = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('wh-admin@example.com', 'admin', 'WH Admin', 'UTC', true) RETURNING id`,
    );
    const replayed = await replayWebhookEvent(dlEventId, admin.rows[0].id, 'iphash');
    expect(replayed.event.status).toBe('processed');

    const dlBookingAfter = await pool.query<{ status: string }>(
      `SELECT status FROM bookings WHERE id = $1`,
      [dlBookingId],
    );
    expect(dlBookingAfter.rows[0].status).toBe('confirmed');

    const audit = await pool.query(
      `SELECT id FROM audit_logs WHERE action = 'webhook.replayed' AND target_id = $1`,
      [dlEventId],
    );
    expect(audit.rowCount).toBe(1);
    expect((await verifyGlobalLedgerBalance(db)).deltaMinor).toBe(0);
  });
});
