import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { PaymentProvider } from '../src/modules/payments/provider.interface.js';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const SVG_PAYLOAD = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function buildEvidenceMultipart(description: string, content: Buffer, filename = 'evidence.png') {
  const boundary = '----HandyLinkT11EvidenceBoundary';
  const partDesc = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="description"\r\n\r\n${description}\r\n`,
  );
  const partFile = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([partDesc, partFile, content, footer]),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('T11 — Disputes Workflow (Pre/Post-Release, Evidence, Transfer Reversal, Negative Balance & Write-Off)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    const { disputesRoutes } = await import('../src/modules/disputes/index.js');
    app = await buildApp({ logger: false });
    await app.register(disputesRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    if (app) await app.close();
    await closeTestResources();
  });

  async function seedUsersAndService() {
    const pool = getTestPool();
    const { signAccessToken } = await import('../src/lib/jwt.js');

    const mkUser = async (email: string, role: 'customer' | 'provider' | 'admin') => {
      const r = await pool.query<{ id: string }>(
        `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
         VALUES ($1, $2, $3, 'UTC', true) RETURNING id`,
        [email, role, `${role} user`],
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

    const prov = await mkUser('d-prov@example.com', 'provider');
    const cust = await mkUser('d-cust@example.com', 'customer');
    const other = await mkUser('d-other@example.com', 'customer');
    const admin = await mkUser('d-admin@example.com', 'admin');

    const svc = await pool.query<{ id: string }>(
      `INSERT INTO services (provider_id, category, title, description, price_minor, currency, duration_minutes)
       VALUES ($1, 'plumbing', 'Pipe Repair', 'Fix kitchen pipe leak', 10000, 'USD', 60) RETURNING id`,
      [prov.id],
    );

    const makeBooking = async (
      code: string,
      status: 'confirmed' | 'completed',
      dayOffset: number,
      fundsReleasedDaysAgo?: number,
    ) => {
      const start = new Date(Date.UTC(2026, 5, 1 + dayOffset, 10, 0, 0));
      const end = new Date(Date.UTC(2026, 5, 1 + dayOffset, 11, 0, 0));
      const releasedAt =
        fundsReleasedDaysAgo !== undefined
          ? new Date(Date.now() - fundsReleasedDaysAgo * 86400 * 1000)
          : null;
      const r = await pool.query<{ id: string }>(
        `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, funds_released_at, completed_at, payment_provider, external_payment_id, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, 'manual', $9, 'USD', 10000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
        [code, cust.id, prov.id, svc.rows[0].id, start, end, status, releasedAt, `EXT-${code}`],
      );
      return r.rows[0].id;
    };

    return { prov, cust, other, admin, makeBooking };
  }

  it('handles pre-release dispute, magic-byte evidence, anti-IDOR, split resolution (0% fee on refund) & full_refund', async () => {
    const { prov, cust, other, admin, makeBooking } = await seedUsersAndService();
    const { db, withTransaction } = await import('../src/db/index.js');
    const { postBookingCapture, verifyGlobalLedgerBalance, getProviderPayableBalanceMinor } =
      await import('../src/modules/ledger/ledger.service.js');
    const { resolveDispute } = await import('../src/modules/disputes/disputes.service.js');
    const pool = getTestPool();

    const b1 = await makeBooking('HL-DP01', 'confirmed', 1);
    await withTransaction((tx) => postBookingCapture(tx, { bookingId: b1, amountMinor: 10000 }));

    // Unrelated user cannot open dispute (403)
    const idorOpen = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${b1}/disputes`,
      headers: { authorization: `Bearer ${other.token}` },
      payload: { reason: 'Not my booking at all!' },
    });
    expect(idorOpen.statusCode).toBe(403);

    // Customer opens pre-release dispute -> booking becomes 'disputed'
    const openRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${b1}/disputes`,
      headers: { authorization: `Bearer ${cust.token}` },
      payload: { reason: 'Provider only finished half the job.' },
    });
    expect(openRes.statusCode).toBe(201);
    const disputeId = openRes.json().dispute.id as string;
    expect(openRes.json().dispute.openedAfterRelease).toBe(false);

    // Disguised SVG evidence rejected (400), valid PNG accepted (201)
    const badEv = buildEvidenceMultipart('bad svg', SVG_PAYLOAD, 'photo.png');
    const badEvRes = await app.inject({
      method: 'POST',
      url: `/api/v1/disputes/${disputeId}/evidence`,
      headers: { authorization: `Bearer ${cust.token}`, 'content-type': badEv.contentTypeHeader },
      payload: badEv.payload,
    });
    expect(badEvRes.statusCode).toBe(400);

    const goodEv = buildEvidenceMultipart('Before and after photo', VALID_PNG);
    const goodEvRes = await app.inject({
      method: 'POST',
      url: `/api/v1/disputes/${disputeId}/evidence`,
      headers: { authorization: `Bearer ${cust.token}`, 'content-type': goodEv.contentTypeHeader },
      payload: goodEv.payload,
    });
    expect(goodEvRes.statusCode).toBe(201);

    // Admin resolves pre-release split: $40 refund ($0 fee), $60 release ($6 fee, $54 provider net)
    await resolveDispute(disputeId, admin.id, {
      resolution: 'split',
      refundAmountMinor: 4000,
      releaseAmountMinor: 6000,
      resolutionNotes: 'Partial completion verified via photos.',
    });

    const b1Row = await pool.query<{ status: string }>(`SELECT status FROM bookings WHERE id = $1`, [
      b1,
    ]);
    expect(b1Row.rows[0].status).toBe('completed');
    expect(await getProviderPayableBalanceMinor(db, prov.id)).toBe(5400);
    const bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.platformFeeRevenueMinor).toBe(600);
    expect(bal.refundsPaidMinor).toBe(4000);
  });

  it('handles post-release 14-day window, irrevocable fee, negative provider balance, transfer reversal & write-off', async () => {
    const { prov, cust, admin, makeBooking } = await seedUsersAndService();
    const { db, withTransaction } = await import('../src/db/index.js');
    const {
      postBookingCapture,
      postEscrowRelease,
      postProviderPayout,
      verifyGlobalLedgerBalance,
      getProviderPayableBalanceMinor,
    } = await import('../src/modules/ledger/ledger.service.js');
    const { resolveDispute, writeoffDisputeDeficit } = await import(
      '../src/modules/disputes/disputes.service.js'
    );
    const pool = getTestPool();

    // Booking released 20 days ago -> outside 14-day dispute window -> 400!
    const oldBooking = await makeBooking('HL-DPOLD', 'completed', 1, 20);
    const oldRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${oldBooking}/disputes`,
      headers: { authorization: `Bearer ${cust.token}` },
      payload: { reason: 'Way too late to dispute this booking.' },
    });
    expect(oldRes.statusCode).toBe(400);

    // Booking released 2 days ago, provider already withdrew $90 via payout
    const bPost = await makeBooking('HL-DPPOST', 'completed', 2, 2);
    const payoutRow = await pool.query<{ id: string }>(
      `INSERT INTO payouts (provider_id, amount_minor, currency, payment_provider, external_transfer_id, status, paid_at)
       VALUES ($1, 9000, 'USD', 'stripe', 'tr_test_payout_1', 'paid', NOW()) RETURNING id`,
      [prov.id],
    );
    await withTransaction(async (tx) => {
      await postBookingCapture(tx, { bookingId: bPost, amountMinor: 10000 });
      await postEscrowRelease(tx, {
        bookingId: bPost,
        providerId: prov.id,
        amountMinor: 10000,
        feeBps: 1000,
      });
      await postProviderPayout(tx, {
        payoutId: payoutRow.rows[0].id,
        providerId: prov.id,
        amountMinor: 9000,
      });
    });
    expect(await getProviderPayableBalanceMinor(db, prov.id)).toBe(0);

    // Open post-release dispute
    const openPost = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bPost}/disputes`,
      headers: { authorization: `Bearer ${cust.token}` },
      payload: { reason: 'Pipe started leaking again the next day.' },
    });
    expect(openPost.statusCode).toBe(201);
    const dPostId = openPost.json().dispute.id as string;
    expect(openPost.json().dispute.openedAfterRelease).toBe(true);

    // Resolve post-release split ($50 refund) with mock Stripe provider where reversal recovers $30
    const mockProvider: Partial<PaymentProvider> = {
      name: 'stripe',
      refundPayment: vi.fn().mockResolvedValue({ externalRefundId: 're_1', status: 'succeeded' }),
      reverseProviderTransfer: vi.fn().mockResolvedValue({
        succeeded: true,
        reversedAmountMinor: 3000,
        externalReversalId: 'trr_1',
      }),
    };

    const resolved = await resolveDispute(
      dPostId,
      admin.id,
      {
        resolution: 'split',
        refundAmountMinor: 5000,
        releaseAmountMinor: 5000,
        resolutionNotes: 'Partial post-release refund approved.',
      },
      'iphash',
      { paymentProvider: mockProvider as PaymentProvider },
    );
    expect(resolved.reversedMinor).toBe(3000);
    // $50 clawed back from provider_payable, $30 recovered via transfer reversal -> -$20 remaining deficit!
    expect(await getProviderPayableBalanceMinor(db, prov.id)).toBe(-2000);

    let bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.platformFeeRevenueMinor).toBe(1000); // platform fee strictly irrevocable!
    expect(bal.payoutsDisbursedMinor).toBe(6000); // $90 - $30 reversed

    // Admin writes off remaining -$20 deficit -> provider_payable returns to 0, Delta stays 0
    await writeoffDisputeDeficit(dPostId, admin.id, {
      amountMinor: 2000,
      notes: 'Provider account closed; uncollectible deficit written off.',
    });
    expect(await getProviderPayableBalanceMinor(db, prov.id)).toBe(0);
    bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.disputeLossMinor).toBe(2000);
  });
});
