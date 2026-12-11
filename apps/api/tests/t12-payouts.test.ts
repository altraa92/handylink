import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

describe('T12 — Provider Payouts, CSV Statements, Row-Locked Disbursement & Admin Batch Export', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    const { payoutsRoutes } = await import('../src/modules/payouts/index.js');
    app = await buildApp({ logger: false });
    await app.register(payoutsRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    if (app) await app.close();
    await closeTestResources();
  });

  it('enforces payable balance checks, blocks concurrent double-payouts via FOR UPDATE, and exports accurate CSVs', async () => {
    const pool = getTestPool();
    const { db, withTransaction } = await import('../src/db/index.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const {
      postBookingCapture,
      postEscrowRelease,
      postPostReleaseDisputeRefund,
      verifyGlobalLedgerBalance,
      getProviderPayableBalanceMinor,
    } = await import('../src/modules/ledger/ledger.service.js');
    const { disburseProviderPayout, exportAdminPayoutsBatchCsv } = await import(
      '../src/modules/payouts/payouts.service.js'
    );

    const mkUser = async (email: string, role: 'customer' | 'provider' | 'admin', name: string) => {
      const r = await pool.query<{ id: string }>(
        `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
         VALUES ($1, $2, $3, 'UTC', true) RETURNING id`,
        [email, role, name],
      );
      const id = r.rows[0].id;
      if (role === 'provider') {
        await pool.query(
          `INSERT INTO provider_profiles (user_id, kyc_status) VALUES ($1, 'approved')`,
          [id],
        );
      }
      return { id, token: signAccessToken({ sub: id, role, email }) };
    };

    const prov1 = await mkUser('pay-p1@example.com', 'provider', '=CMD() Evil Provider');
    const prov2 = await mkUser('pay-p2@example.com', 'provider', 'Negative Prov');
    const cust = await mkUser('pay-c1@example.com', 'customer', 'Customer');
    const admin = await mkUser('pay-admin@example.com', 'admin', 'Admin');

    // Customer blocked from provider payout routes (403)
    const custForbid = await app.inject({
      method: 'GET',
      url: '/api/v1/provider/payouts',
      headers: { authorization: `Bearer ${cust.token}` },
    });
    expect(custForbid.statusCode).toBe(403);

    // Zero balance payout rejected (422)
    await expect(
      disburseProviderPayout(admin.id, { providerId: prov1.id, manualRef: 'ACH-ZERO' }),
    ).rejects.toMatchObject({ statusCode: 422 });

    // Credit prov1 with $90 (booking release), debit prov2 to -$50 (dispute clawback)
    await withTransaction(async (tx) => {
      const b1 = '11111111-1111-4111-8111-111111111111';
      await postBookingCapture(tx, { bookingId: b1, amountMinor: 10000 });
      await postEscrowRelease(tx, {
        bookingId: b1,
        providerId: prov1.id,
        amountMinor: 10000,
        feeBps: 1000,
      });
      await postPostReleaseDisputeRefund(tx, {
        disputeId: '22222222-2222-4222-8222-222222222222',
        providerId: prov2.id,
        refundMinor: 5000,
      });
    });

    // Negative balance reported cleanly on provider overview & blocked from payout (422)
    const negOverview = await app.inject({
      method: 'GET',
      url: '/api/v1/provider/payouts',
      headers: { authorization: `Bearer ${prov2.token}` },
    });
    expect(negOverview.statusCode).toBe(200);
    expect(negOverview.json().payableBalanceMinor).toBe(-5000);
    expect(negOverview.json().isNegativeBalance).toBe(true);
    await expect(
      disburseProviderPayout(admin.id, { providerId: prov2.id, manualRef: 'ACH-NEG' }),
    ).rejects.toMatchObject({ statusCode: 422 });

    // Admin batch CSV lists ONLY positive-balance prov1 AND neutralizes leading '=' formula injection!
    const batchCsv = await exportAdminPayoutsBatchCsv();
    expect(batchCsv).toContain(prov1.id);
    expect(batchCsv).not.toContain(prov2.id);
    expect(batchCsv).toContain("'=CMD() Evil Provider");

    // Concurrent double-payout race for full $90 -> EXACTLY 1 succeeds, 1 rejects (422)!
    const race = await Promise.allSettled([
      disburseProviderPayout(admin.id, {
        providerId: prov1.id,
        amountMinor: 9000,
        manualRef: 'ACH-RACE-1',
      }),
      disburseProviderPayout(admin.id, {
        providerId: prov1.id,
        amountMinor: 9000,
        manualRef: 'ACH-RACE-2',
      }),
    ]);
    const succeeded = race.filter((r) => r.status === 'fulfilled');
    const failed = race.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);

    expect(await getProviderPayableBalanceMinor(db, prov1.id)).toBe(0);
    expect((await verifyGlobalLedgerBalance(db)).deltaMinor).toBe(0);

    // Provider CSV statement returns 200 text/csv with both release and payout rows
    const csvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/provider/payouts/statement.csv',
      headers: { authorization: `Bearer ${prov1.token}` },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body).toContain('escrow_release');
    expect(csvRes.body).toContain('payout');
  });
});
