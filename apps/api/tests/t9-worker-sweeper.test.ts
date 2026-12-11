import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('T9 — BullMQ Queues & 1-Min Postgres Reconciliation Sweeper', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    const { closeQueues } = await import('../src/lib/queue.js');
    await closeQueues();
    await closeTestResources();
  });

  it('expires overdue holds, auto-releases confirmed/in_progress bookings, sends 24h/1h reminders once, purges overdue KYC docs & retries failed webhooks', async () => {
    const pool = getTestPool();
    const { db, withTransaction } = await import('../src/db/index.js');
    const { postBookingCapture, verifyGlobalLedgerBalance, getProviderPayableBalanceMinor } =
      await import('../src/modules/ledger/ledger.service.js');
    const { uploadPrivateFile } = await import('../src/lib/s3.js');
    const worker = await import('../src/worker.js');

    // Create provider & customer
    const prov = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('sweep-prov@example.com', 'provider', 'Sweep Prov', 'UTC', true) RETURNING id`,
    );
    const cust = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('sweep-cust@example.com', 'customer', 'Sweep Cust', 'UTC', true) RETURNING id`,
    );
    const provId = prov.rows[0].id;
    const custId = cust.rows[0].id;

    // Upload real private KYC doc with purge date in the past
    const kycUpload = await uploadPrivateFile(VALID_PNG, `kyc/${provId}`, { allowPdf: true });
    await pool.query(
      `INSERT INTO provider_profiles (user_id, kyc_status, kyc_doc_s3_key, kyc_doc_purge_at)
       VALUES ($1, 'approved', $2, NOW() - INTERVAL '1 hour')`,
      [provId, kycUpload.key],
    );

    const svc = await pool.query<{ id: string }>(
      `INSERT INTO services (provider_id, category, title, description, price_minor, currency, duration_minutes)
       VALUES ($1, 'cleaning', 'Sweep Clean', 'Deep clean service', 10000, 'USD', 60) RETURNING id`,
      [provId],
    );
    const svcId = svc.rows[0].id;

    // 1. Overdue held booking -> should become expired
    const heldRow = await pool.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, hold_expires_at, payment_provider, external_payment_id, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
       VALUES ('HL-SW01', $1, $2, $3, NOW() + INTERVAL '5 days', NOW() + INTERVAL '5 days 1 hour', 'held', NOW() - INTERVAL '2 minutes', 'manual', 'MAN-SW01', 'USD', 10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
      [custId, provId, svcId],
    );

    // 2. Confirmed booking past auto_release_at (with escrow captured in ledger) -> should auto-release
    const autoRelRow = await pool.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, auto_release_at, payment_provider, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
       VALUES ('HL-SW02', $1, $2, $3, NOW() - INTERVAL '50 hours', NOW() - INTERVAL '49 hours', 'confirmed', NOW() - INTERVAL '1 hour', 'manual', 'USD', 10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
      [custId, provId, svcId],
    );
    await withTransaction((tx) =>
      postBookingCapture(tx, { bookingId: autoRelRow.rows[0].id, amountMinor: 10000 }),
    );

    // 3. Confirmed booking starting in 30 min -> triggers BOTH 24h and 1h reminders once
    const remRow = await pool.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, auto_release_at, payment_provider, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
       VALUES ('HL-SW03', $1, $2, $3, NOW() + INTERVAL '30 minutes', NOW() + INTERVAL '90 minutes', 'confirmed', NOW() + INTERVAL '50 hours', 'manual', 'USD', 10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
      [custId, provId, svcId],
    );

    // 4. Failed webhook due for retry
    const whRow = await pool.query<{ id: string }>(
      `INSERT INTO webhook_events (provider, external_event_id, event_type, payload_json, signature_verified, status, attempts, max_attempts, next_retry_at)
       VALUES ('manual', 'evt-sweep-retry-1', 'payment.succeeded', '{}'::jsonb, true, 'failed', 1, 5, NOW() - INTERVAL '1 minute') RETURNING id`,
    );

    // First sweep executes all actions
    const run1 = await worker.runReconciliationSweep();
    expect(run1.expiredIds).toContain(heldRow.rows[0].id);
    expect(run1.releasedIds).toContain(autoRelRow.rows[0].id);
    expect(run1.sent24hIds).toContain(remRow.rows[0].id);
    expect(run1.sent1hIds).toContain(remRow.rows[0].id);
    expect(run1.purgedProviderIds).toContain(provId);
    expect(run1.retriedEventIds).toContain(whRow.rows[0].id);

    // Verify DB state
    const heldAfter = await pool.query<{ status: string }>(
      `SELECT status FROM bookings WHERE id = $1`,
      [heldRow.rows[0].id],
    );
    expect(heldAfter.rows[0].status).toBe('expired');

    const relAfter = await pool.query<{ status: string; funds_released_at: Date | null }>(
      `SELECT status, funds_released_at FROM bookings WHERE id = $1`,
      [autoRelRow.rows[0].id],
    );
    expect(relAfter.rows[0].status).toBe('completed');
    expect(relAfter.rows[0].funds_released_at).not.toBeNull();
    expect(await getProviderPayableBalanceMinor(db, provId)).toBe(9000);
    expect((await verifyGlobalLedgerBalance(db)).deltaMinor).toBe(0);

    const kycAfter = await pool.query<{ kyc_doc_s3_key: string | null }>(
      `SELECT kyc_doc_s3_key FROM provider_profiles WHERE user_id = $1`,
      [provId],
    );
    expect(kycAfter.rows[0].kyc_doc_s3_key).toBeNull();
    const kycAudit = await pool.query(
      `SELECT id FROM audit_logs WHERE action = 'kyc.document_purged' AND target_id = $1`,
      [provId],
    );
    expect(kycAudit.rowCount).toBe(1);

    const notifCount1 = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM notifications`,
    );

    // Second sweep MUST be completely idempotent (zero duplicate reminders, releases, purges, retries)
    const run2 = await worker.runReconciliationSweep();
    expect(run2.expiredIds).toHaveLength(0);
    expect(run2.releasedIds).toHaveLength(0);
    expect(run2.sent24hIds).toHaveLength(0);
    expect(run2.sent1hIds).toHaveLength(0);
    expect(run2.purgedProviderIds).toHaveLength(0);
    expect(run2.retriedEventIds).toHaveLength(0);

    const notifCount2 = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM notifications`,
    );
    expect(notifCount2.rows[0].cnt).toBe(notifCount1.rows[0].cnt);
  });
});
