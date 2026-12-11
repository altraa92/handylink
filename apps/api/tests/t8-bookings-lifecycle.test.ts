import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

function buildManualProofMultipart(manualBankRef: string, content: Buffer, filename = 'receipt.png') {
  const boundary = '----HandyLinkT8ProofBoundary';
  const partRef = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="manualBankRef"\r\n\r\n${manualBankRef}\r\n`,
  );
  const partFile = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([partRef, partFile, content, footer]),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('T8 — Booking Lifecycle, Anti-Tamper, Tiered Cancels, Provider Penalty & Escrow Release', () => {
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
    if (app) await app.close();
    await closeTestResources();
  });

  async function setupFixture() {
    const pool = getTestPool();
    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'life-prov@example.com',
        password: 'StrongPassword123!',
        fullName: 'Life Provider',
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
        email: 'life-cust@example.com',
        password: 'StrongPassword123!',
        fullName: 'Life Customer',
        role: 'customer',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const custId = custReg.json().user.id as string;
    const custToken = custReg.json().accessToken as string;

    const otherReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'other-cust@example.com',
        password: 'StrongPassword123!',
        fullName: 'Other Customer',
        role: 'customer',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const otherToken = otherReg.json().accessToken as string;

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

    const svcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        category: 'cleaning',
        title: 'Standard Clean',
        description: 'Full home cleaning service.',
        priceMinor: 10000,
        durationMinutes: 60,
      },
    });
    const serviceId = svcRes.json().service.id as string;

    return { provId, provToken, custId, custToken, otherToken, serviceId };
  }

  it('rejects price tampering, handles manual proof (unique ref), capture, start, reschedule, confirm & anti-IDOR', async () => {
    const { provId, provToken, custToken, otherToken, serviceId } = await setupFixture();
    const { handlePaymentSucceeded } = await import('../src/modules/bookings/bookings.service.js');
    const { verifyGlobalLedgerBalance, getProviderPayableBalanceMinor } = await import(
      '../src/modules/ledger/ledger.service.js'
    );
    const { db } = await import('../src/db/index.js');

    const start1 = new Date(Date.now() + 72 * 3600 * 1000);
    start1.setUTCMinutes(0, 0, 0);

    // Client-tampered price MUST be rejected with 400
    const tampered = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId,
        startsAtUtc: start1.toISOString(),
        customerTimezone: 'UTC',
        tosVersion: '2026-01',
        priceMinor: 1,
      },
    });
    expect(tampered.statusCode).toBe(400);

    // Valid hold -> 201 with server-snapshotted price (10000) and Free fee (1000 bps)
    const holdRes = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId,
        startsAtUtc: start1.toISOString(),
        customerTimezone: 'UTC',
        tosVersion: '2026-01',
      },
    });
    expect(holdRes.statusCode).toBe(201);
    const bookingId = holdRes.json().booking.id as string;
    expect(holdRes.json().booking.priceMinor).toBe(10000);
    expect(holdRes.json().booking.platformFeeBps).toBe(1000);
    expect(holdRes.json().checkout.mode).toBe('manual_transfer');

    // Anti-IDOR: other customer cannot read booking
    const idorGet = await app.inject({
      method: 'GET',
      url: `/api/v1/bookings/${bookingId}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(idorGet.statusCode).toBe(403);

    // Manual proof upload -> payment_pending_review
    const mp = buildManualProofMultipart('BANK-REF-UNIQ-01', VALID_PNG);
    const proofRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/manual-proof`,
      headers: { authorization: `Bearer ${custToken}`, 'content-type': mp.contentTypeHeader },
      payload: mp.payload,
    });
    expect(proofRes.statusCode).toBe(200);
    expect(proofRes.json().booking.status).toBe('payment_pending_review');

    // Second booking attempting to reuse BANK-REF-UNIQ-01 -> 409 DUPLICATE_RESOURCE
    const start2 = new Date(start1.getTime() + 4 * 3600 * 1000);
    const hold2 = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId,
        startsAtUtc: start2.toISOString(),
        customerTimezone: 'UTC',
        tosVersion: '2026-01',
      },
    });
    const booking2Id = hold2.json().booking.id as string;
    const dupMp = buildManualProofMultipart('BANK-REF-UNIQ-01', VALID_PNG);
    const dupProof = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${booking2Id}/manual-proof`,
      headers: { authorization: `Bearer ${custToken}`, 'content-type': dupMp.contentTypeHeader },
      payload: dupMp.payload,
    });
    expect(dupProof.statusCode).toBe(409);

    // Payment captured -> confirmed + auto_release_at set + ledger balanced
    const cap1 = await handlePaymentSucceeded({ bookingId, externalPaymentId: 'MAN-CAP-1' });
    expect(cap1.booking.status).toBe('confirmed');
    expect(cap1.alreadyConfirmed).toBe(false);
    // Idempotent repeat
    const cap2 = await handlePaymentSucceeded({ bookingId, externalPaymentId: 'MAN-CAP-1' });
    expect(cap2.alreadyConfirmed).toBe(true);

    // Reschedule confirmed booking (+2h)
    const start1Moved = new Date(start1.getTime() + 2 * 3600 * 1000);
    const resched = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/reschedule`,
      headers: { authorization: `Bearer ${custToken}` },
      payload: { startsAtUtc: start1Moved.toISOString() },
    });
    expect(resched.statusCode).toBe(200);
    expect(new Date(resched.json().booking.startsAt).toISOString()).toBe(start1Moved.toISOString());

    // Provider starts job -> in_progress, then customer confirms completion -> completed + $90 payable
    const started = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/start`,
      headers: { authorization: `Bearer ${provToken}` },
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().booking.status).toBe('in_progress');

    const confirmedDone = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/confirm-completion`,
      headers: { authorization: `Bearer ${custToken}` },
    });
    expect(confirmedDone.statusCode).toBe(200);
    expect(confirmedDone.json().booking.status).toBe('completed');

    expect(await getProviderPayableBalanceMinor(db, provId)).toBe(9000);
    const bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.platformFeeRevenueMinor).toBe(1000);
  });

  it('enforces customer tiered refund splits (0% fee on refund) and provider cancel penalty (100% refund + strike)', async () => {
    const { provId, provToken, custToken, serviceId } = await setupFixture();
    const { handlePaymentSucceeded } = await import('../src/modules/bookings/bookings.service.js');
    const { verifyGlobalLedgerBalance, getProviderPayableBalanceMinor } = await import(
      '../src/modules/ledger/ledger.service.js'
    );
    const { db } = await import('../src/db/index.js');
    const pool = getTestPool();

    const makeConfirmed = async (hoursFromNow: number) => {
      const start = new Date(Date.now() + hoursFromNow * 3600 * 1000);
      start.setUTCMinutes(0, 0, 0);
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { authorization: `Bearer ${custToken}` },
        payload: {
          serviceId,
          startsAtUtc: start.toISOString(),
          customerTimezone: 'UTC',
          tosVersion: '2026-01',
        },
      });
      expect(r.statusCode).toBe(201);
      const id = r.json().booking.id as string;
      await handlePaymentSucceeded({ bookingId: id, externalPaymentId: `MAN-${id.slice(0, 8)}` });
      return id;
    };

    // 1. Customer cancels 36h before start -> 50% refund ($50, $0 fee), $5 fee on kept $50, $45 provider net
    const bPartial = await makeConfirmed(36);
    const cPartial = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bPartial}/cancel`,
      headers: { authorization: `Bearer ${custToken}` },
    });
    expect(cPartial.statusCode).toBe(200);
    expect(cPartial.json().refundMinor).toBe(5000);
    expect(await getProviderPayableBalanceMinor(db, provId)).toBe(4500);

    // 2. Provider cancels 6h before start -> ignores window, 100% refund ($100), +1 strike, audit logged
    const bProvCancel = await makeConfirmed(6);
    const cProv = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bProvCancel}/cancel`,
      headers: { authorization: `Bearer ${provToken}` },
    });
    expect(cProv.statusCode).toBe(200);
    expect(cProv.json().refundMinor).toBe(10000);

    const strikeRow = await pool.query<{ cancellation_strikes: number }>(
      `SELECT cancellation_strikes FROM provider_profiles WHERE user_id = $1`,
      [provId],
    );
    expect(strikeRow.rows[0].cancellation_strikes).toBe(1);

    const audit = await pool.query(
      `SELECT id FROM audit_logs WHERE action = 'booking.canceled_by_provider' AND target_id = $1`,
      [bProvCancel],
    );
    expect(audit.rowCount).toBe(1);

    const bal = await verifyGlobalLedgerBalance(db);
    expect(bal.deltaMinor).toBe(0);
    expect(bal.platformFeeRevenueMinor).toBe(500);
    expect(bal.refundsPaidMinor).toBe(15000);
  });
});
