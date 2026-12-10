import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ALL_APP_TABLES,
  closeTestResources,
  configureTestEnv,
  getTestPool,
  resetDatabase,
} from './setup.js';

configureTestEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('T1 — Monorepo Skeleton, Schema, Constraints & Health', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    await closeTestResources();
  });

  it('includes required workspace and infrastructure config files', () => {
    const expectedFiles = [
      'package.json',
      'pnpm-workspace.yaml',
      '.env.example',
      'docker-compose.yml',
      'packages/shared/package.json',
      'apps/api/package.json',
      'apps/api/drizzle.config.ts',
      'apps/web/package.json',
    ];
    for (const rel of expectedFiles) {
      expect(fs.existsSync(path.join(repoRoot, rel)), `Missing file: ${rel}`).toBe(true);
    }
  });

  it('has postgis and btree_gist extensions and all 19 core tables with BIGINT money columns', async () => {
    const pool = getTestPool();

    const extRes = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'btree_gist')`
    );
    const exts = extRes.rows.map((r) => r.extname).sort();
    expect(exts).toEqual(['btree_gist', 'postgis']);

    const tableRes = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const tables = new Set(tableRes.rows.map((r) => r.table_name));
    for (const t of ALL_APP_TABLES) {
      expect(tables.has(t), `Missing table: ${t}`).toBe(true);
    }

    const moneyCols: Array<[string, string]> = [
      ['services', 'price_minor'],
      ['bookings', 'price_minor'],
      ['disputes', 'refund_amount_minor'],
      ['disputes', 'release_amount_minor'],
      ['ledger_entries', 'amount_minor'],
      ['payouts', 'amount_minor'],
    ];
    for (const [tableName, colName] of moneyCols) {
      const colRes = await pool.query<{ data_type: string }>(
        `SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
        [tableName, colName]
      );
      expect(colRes.rows[0]?.data_type, `${tableName}.${colName} must be bigint`).toBe('bigint');
    }

    // Verify GiST index on provider_profiles.location
    const gistIdxRes = await pool.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'provider_profiles' AND indexdef ILIKE '%USING gist%' AND indexdef ILIKE '%location%'`
    );
    expect(gistIdxRes.rows.length).toBeGreaterThanOrEqual(1);

    // Verify unique constraint/index on webhook_events (provider, external_event_id)
    const webhookIdxRes = await pool.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'webhook_events' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%provider%' AND indexdef ILIKE '%external_event_id%'`
    );
    expect(webhookIdxRes.rows.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces bookings_no_overlap (23P01), half-open [) adjacency, non-blocking statuses, and ends_at > starts_at', async () => {
    const pool = getTestPool();

    const cust = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('cust@example.com', 'customer', 'Jane Customer', 'America/New_York', true)
       RETURNING id`
    );
    const prov = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('prov@example.com', 'provider', 'Bob Provider', 'America/New_York', true)
       RETURNING id`
    );
    const customerId = cust.rows[0].id;
    const providerId = prov.rows[0].id;

    await pool.query(
      `INSERT INTO provider_profiles (user_id, bio, city_label, location, service_radius_km, kyc_status, cancellation_policy_json)
       VALUES ($1, 'Pro cleaner', 'New York, NY', ST_SetSRID(ST_MakePoint(-73.9857, 40.7484), 4326)::geography, 25, 'approved', '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb)`,
      [providerId]
    );

    const svc = await pool.query<{ id: string }>(
      `INSERT INTO services (provider_id, category, title, description, price_minor, currency, duration_minutes)
       VALUES ($1, 'cleaning', 'Deep Clean', 'Full apartment clean', 10000, 'USD', 120)
       RETURNING id`,
      [providerId]
    );
    const serviceId = svc.rows[0].id;

    const insertBooking = (
      code: string,
      startsAt: string,
      endsAt: string,
      status: string
    ) =>
      pool.query(
        `INSERT INTO bookings (
          booking_code, customer_id, provider_id, service_id,
          starts_at, ends_at, status, payment_provider, currency,
          price_minor, platform_fee_bps, cancellation_policy_snapshot,
          customer_timezone, provider_timezone
        ) VALUES (
          $1, $2, $3, $4,
          $5::timestamptz, $6::timestamptz, $7, 'manual', 'USD',
          10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb,
          'America/New_York', 'America/New_York'
        )`,
        [code, customerId, providerId, serviceId, startsAt, endsAt, status]
      );

    // 1. Base active booking [10:00, 12:00)
    await insertBooking('HL-T10001', '2026-06-01T10:00:00Z', '2026-06-01T12:00:00Z', 'held');

    // 2. Overlapping confirmed booking [11:00, 13:00) -> 23P01
    await expect(
      insertBooking('HL-T10002', '2026-06-01T11:00:00Z', '2026-06-01T13:00:00Z', 'confirmed')
    ).rejects.toMatchObject({ code: '23P01' });

    // 3. Overlapping payment_pending_review [09:30, 10:30) -> 23P01
    await expect(
      insertBooking(
        'HL-T10003',
        '2026-06-01T09:30:00Z',
        '2026-06-01T10:30:00Z',
        'payment_pending_review'
      )
    ).rejects.toMatchObject({ code: '23P01' });

    // 4. Adjacent half-open [12:00, 14:00) -> succeeds
    await expect(
      insertBooking('HL-T10004', '2026-06-01T12:00:00Z', '2026-06-01T14:00:00Z', 'confirmed')
    ).resolves.toBeDefined();

    // 5. Overlapping expired booking [10:00, 12:00) -> succeeds (non-blocking)
    await expect(
      insertBooking('HL-T10005', '2026-06-01T10:00:00Z', '2026-06-01T12:00:00Z', 'expired')
    ).resolves.toBeDefined();

    // 6. ends_at <= starts_at -> CHECK violation (23514)
    await expect(
      insertBooking('HL-T10006', '2026-06-02T12:00:00Z', '2026-06-02T12:00:00Z', 'held')
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('enforces deferred double-entry balance trigger, min 2 legs, amount > 0, and append-only immutability', async () => {
    const pool = getTestPool();

    const a1 = await pool.query<{ id: string }>(
      `INSERT INTO ledger_accounts (code, type, currency) VALUES ('booking_cash_clearing', 'asset', 'USD') RETURNING id`
    );
    const a2 = await pool.query<{ id: string }>(
      `INSERT INTO ledger_accounts (code, type, currency) VALUES ('escrow_held_liability', 'liability', 'USD') RETURNING id`
    );
    const cashId = a1.rows[0].id;
    const escrowId = a2.rows[0].id;
    const refId = '11111111-1111-4111-8111-111111111111';

    // 1. Balanced transaction commits cleanly
    const client1 = await pool.connect();
    let txId = '';
    try {
      await client1.query('BEGIN');
      const tx = await client1.query<{ id: string }>(
        `INSERT INTO ledger_transactions (idempotency_key, reference_type, reference_id, description)
         VALUES ('t1-balanced', 'booking_capture', $1, 'Balanced capture') RETURNING id`,
        [refId]
      );
      txId = tx.rows[0].id;
      await client1.query(
        `INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor)
         VALUES ($1, $2, 'debit', 10000), ($1, $3, 'credit', 10000)`,
        [txId, cashId, escrowId]
      );
      await client1.query('COMMIT');
    } finally {
      client1.release();
    }
    expect(txId).toBeTruthy();

    // 2. Unbalanced transaction MUST fail on COMMIT
    const client2 = await pool.connect();
    try {
      await client2.query('BEGIN');
      const tx = await client2.query<{ id: string }>(
        `INSERT INTO ledger_transactions (idempotency_key, reference_type, reference_id, description)
         VALUES ('t1-unbalanced', 'booking_capture', $1, 'Unbalanced capture') RETURNING id`,
        [refId]
      );
      await client2.query(
        `INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor)
         VALUES ($1, $2, 'debit', 10000), ($1, $3, 'credit', 9000)`,
        [tx.rows[0].id, cashId, escrowId]
      );
      await expect(client2.query('COMMIT')).rejects.toThrow();
      await client2.query('ROLLBACK').catch(() => {});
    } finally {
      client2.release();
    }

    // 3. Single-leg transaction (COUNT < 2) MUST fail on COMMIT
    const client3 = await pool.connect();
    try {
      await client3.query('BEGIN');
      const tx = await client3.query<{ id: string }>(
        `INSERT INTO ledger_transactions (idempotency_key, reference_type, reference_id, description)
         VALUES ('t1-single-leg', 'booking_capture', $1, 'Single leg') RETURNING id`,
        [refId]
      );
      await client3.query(
        `INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor)
         VALUES ($1, $2, 'debit', 5000)`,
        [tx.rows[0].id, cashId]
      );
      await expect(client3.query('COMMIT')).rejects.toThrow();
      await client3.query('ROLLBACK').catch(() => {});
    } finally {
      client3.release();
    }

    // 4. Non-positive amount_minor MUST fail CHECK constraint (23514)
    const client4 = await pool.connect();
    try {
      await client4.query('BEGIN');
      const tx = await client4.query<{ id: string }>(
        `INSERT INTO ledger_transactions (idempotency_key, reference_type, reference_id, description)
         VALUES ('t1-zero-amt', 'booking_capture', $1, 'Zero amount') RETURNING id`,
        [refId]
      );
      await expect(
        client4.query(
          `INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor)
           VALUES ($1, $2, 'debit', 0)`,
          [tx.rows[0].id, cashId]
        )
      ).rejects.toMatchObject({ code: '23514' });
      await client4.query('ROLLBACK');
    } finally {
      client4.release();
    }

    // 5. Duplicate idempotency_key MUST fail (23505)
    await expect(
      pool.query(
        `INSERT INTO ledger_transactions (idempotency_key, reference_type, reference_id, description)
         VALUES ('t1-balanced', 'booking_capture', $1, 'Dup key')`,
        [refId]
      )
    ).rejects.toMatchObject({ code: '23505' });

    // 6. Append-only immutability on ledger_transactions, ledger_entries, audit_logs
    await expect(
      pool.query(`UPDATE ledger_transactions SET description = 'tampered' WHERE id = $1`, [txId])
    ).rejects.toThrow();
    await expect(
      pool.query(`DELETE FROM ledger_transactions WHERE id = $1`, [txId])
    ).rejects.toThrow();
    await expect(
      pool.query(`UPDATE ledger_entries SET amount_minor = 1 WHERE transaction_id = $1`, [txId])
    ).rejects.toThrow();
    await expect(
      pool.query(`DELETE FROM ledger_entries WHERE transaction_id = $1`, [txId])
    ).rejects.toThrow();

    const audit = await pool.query<{ id: string }>(
      `INSERT INTO audit_logs (action, target_type, target_id, metadata_json)
       VALUES ('system.test', 'booking', $1, '{}'::jsonb) RETURNING id`,
      [refId]
    );
    await expect(
      pool.query(`UPDATE audit_logs SET action = 'tampered' WHERE id = $1`, [audit.rows[0].id])
    ).rejects.toThrow();
    await expect(
      pool.query(`DELETE FROM audit_logs WHERE id = $1`, [audit.rows[0].id])
    ).rejects.toThrow();
  });

  it('serves GET /health = 200 and structured 404 envelope on unknown routes', async () => {
    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    const healthBody = healthRes.json();
    expect(healthBody.status).toBe('ok');
    expect(healthBody.db).toBe('ok');
    expect(healthBody.redis).toBe('ok');

    const notFoundRes = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
    expect(notFoundRes.statusCode).toBe(404);
    const notFoundBody = notFoundRes.json();
    expect(notFoundBody).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.any(String),
      },
    });
  });
});
