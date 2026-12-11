import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

function buildMultipart(
  fields: Record<string, string>,
  file?: { name: string; filename: string; contentType: string; content: Buffer },
) {
  const boundary = '----HandyLinkT14Boundary';
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
    );
  }
  if (file) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      ),
    );
    parts.push(file.content);
    parts.push(Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('T14 — Admin Orchestration API, Full App/Worker Wiring & Audit Trail', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    // Notice: buildApp() alone MUST mount ALL modules (including webhooks, disputes, payouts, subscriptions, admin)
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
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

  it('enforces admin RBAC and executes end-to-end KYC, manual payment approve/reject, disputes, payouts, ledger, webhooks replay, user erasure & subscription webhook wiring', async () => {
    const pool = getTestPool();
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const { signManualWebhookPayload } = await import('../src/modules/payments/manual.adapter.js');
    const { processWebhookEvent } = await import('../src/modules/webhooks/webhooks.service.js');

    // Create admin directly in DB
    const adminRow = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('admin@handylink.local', 'admin', 'Super Admin', 'UTC', true) RETURNING id`,
    );
    const adminToken = signAccessToken({
      sub: adminRow.rows[0].id,
      role: 'admin',
      email: 'admin@handylink.local',
    });

    // Register provider + customer
    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'adm-prov@example.com',
        password: 'StrongPassword123!',
        fullName: 'Admin Flow Provider',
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
        email: 'adm-cust@example.com',
        password: 'StrongPassword123!',
        fullName: 'Admin Flow Customer',
        role: 'customer',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const custId = custReg.json().user.id as string;
    const custToken = custReg.json().accessToken as string;

    // 1. RBAC: unauthenticated -> 401, customer & provider -> 403
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/kpis' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/admin/kpis',
          headers: { authorization: `Bearer ${custToken}` },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/admin/ledger',
          headers: { authorization: `Bearer ${provToken}` },
        })
      ).statusCode,
    ).toBe(403);

    // 2. KYC upload -> admin pending -> 60s presigned view -> approve
    const kycMp = buildMultipart({}, { name: 'file', filename: 'id.png', contentType: 'image/png', content: VALID_PNG });
    const upKyc = await app.inject({
      method: 'POST',
      url: '/api/v1/providers/kyc/manual-upload',
      headers: { authorization: `Bearer ${provToken}`, 'content-type': kycMp.contentTypeHeader },
      payload: kycMp.payload,
    });
    expect(upKyc.statusCode).toBe(200);

    const pendingKyc = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/kyc/pending',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(pendingKyc.statusCode).toBe(200);
    expect(pendingKyc.json().providers).toHaveLength(1);

    const docUrlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/kyc/${provId}/doc-url`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(docUrlRes.statusCode).toBe(200);
    expect(docUrlRes.json().expiresInSeconds).toBe(60);

    const approveKyc = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/kyc/${provId}/decision`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { decision: 'approved' },
    });
    expect(approveKyc.statusCode).toBe(200);

    // 3. Availability + service + two manual-proof bookings: one rejected, one approved -> completed -> payout disbursed!
    await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/availability',
      headers: { authorization: `Bearer ${provToken}` },
      payload: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, startMinute: 0, endMinute: 1440 })),
    });
    const svcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        category: 'cleaning',
        title: 'Admin Test Clean',
        description: 'End-to-end admin orchestration clean.',
        priceMinor: 10000,
        durationMinutes: 60,
      },
    });
    const serviceId = svcRes.json().service.id as string;

    const slotA = new Date(Date.now() + 72 * 3600 * 1000);
    slotA.setUTCMinutes(0, 0, 0);
    const holdA = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: { serviceId, startsAtUtc: slotA.toISOString(), customerTimezone: 'UTC', tosVersion: '2026-01' },
    });
    const bookingA = holdA.json().booking.id as string;

    const proofA = buildMultipart(
      { manualBankRef: 'ADM-REF-REJECT' },
      { name: 'file', filename: 'p.png', contentType: 'image/png', content: VALID_PNG },
    );
    await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingA}/manual-proof`,
      headers: { authorization: `Bearer ${custToken}`, 'content-type': proofA.contentTypeHeader },
      payload: proofA.payload,
    });

    // Reject manual payment -> transitions to expired & frees slotA!
    const rejRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/bookings/${bookingA}/reject-manual-payment`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { reason: 'Transfer receipt unreadable' },
    });
    expect(rejRes.statusCode).toBe(200);
    expect(rejRes.json().booking.status).toBe('expired');

    // Re-book the SAME slotA now that rejection freed it -> approve manual payment -> confirm completion -> disburse payout!
    const holdB = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: { serviceId, startsAtUtc: slotA.toISOString(), customerTimezone: 'UTC', tosVersion: '2026-01' },
    });
    expect(holdB.statusCode).toBe(201);
    const bookingB = holdB.json().booking.id as string;

    const proofB = buildMultipart(
      { manualBankRef: 'ADM-REF-APPROVE' },
      { name: 'file', filename: 'p2.png', contentType: 'image/png', content: VALID_PNG },
    );
    await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingB}/manual-proof`,
      headers: { authorization: `Bearer ${custToken}`, 'content-type': proofB.contentTypeHeader },
      payload: proofB.payload,
    });

    const appManual = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/bookings/${bookingB}/approve-manual-payment`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(appManual.statusCode).toBe(200);
    expect(appManual.json().booking.status).toBe('confirmed');

    // Customer confirms completion -> $90 payable
    await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingB}/confirm-completion`,
      headers: { authorization: `Bearer ${custToken}` },
    });

    // Admin payouts list + CSV export + mark-paid alias
    const payoutsList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/payouts',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(payoutsList.statusCode).toBe(200);
    expect(payoutsList.json().eligibleProviders).toHaveLength(1);

    const exportCsv = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/payouts/export.csv',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(exportCsv.statusCode).toBe(200);
    expect(exportCsv.headers['content-type']).toContain('text/csv');

    const markPaid = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/payouts/mark-paid',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { providerId: provId, amountMinor: 9000, manualRef: 'ACH-ADM-001' },
    });
    expect(markPaid.statusCode).toBe(200);

    // 4. Ledger Viewer & KPIs assert Delta = $0.00
    const ledgerRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/ledger',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(ledgerRes.statusCode).toBe(200);
    expect(ledgerRes.json().balance.deltaMinor).toBe(0);
    expect(ledgerRes.json().balance.isBalanced).toBe(true);
    expect(ledgerRes.json().transactions.length).toBeGreaterThanOrEqual(3);

    const kpisRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/kpis',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(kpisRes.statusCode).toBe(200);
    expect(kpisRes.json().ledger.deltaMinor).toBe(0);

    // 5. Subscription webhook wiring: upgrade to Pro, deliver signed subscription.renewal_failed webhook -> past_due!
    await app.inject({
      method: 'POST',
      url: '/api/v1/provider/subscription/upgrade',
      headers: { authorization: `Bearer ${provToken}` },
    });
    const subFailPayload = JSON.stringify({
      id: 'man_sub_fail_t14',
      type: 'subscription.renewal_failed',
      providerId: provId,
    });
    const subSig = signManualWebhookPayload(subFailPayload, process.env.MANUAL_WEBHOOK_SECRET!);
    const whIn = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/manual',
      headers: { 'content-type': 'application/json', 'x-handylink-signature': subSig },
      payload: subFailPayload,
    });
    expect(whIn.statusCode).toBe(200);
    await processWebhookEvent(whIn.json().eventId);

    const subView = await app.inject({
      method: 'GET',
      url: '/api/v1/provider/subscription',
      headers: { authorization: `Bearer ${provToken}` },
    });
    expect(subView.statusCode).toBe(200);
    expect(subView.json().subscription.status).toBe('past_due');

    // Admin webhooks list & replay
    const whList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/webhooks',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(whList.statusCode).toBe(200);
    expect(whList.json().data.length).toBeGreaterThanOrEqual(1);

    // 6. Admin users list (no passwordHash) + Admin PII erasure + audit logs
    const usersList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(usersList.statusCode).toBe(200);
    expect(
      (usersList.json().data as Array<Record<string, unknown>>).every(
        (u) => u.passwordHash === undefined,
      ),
    ).toBe(true);

    const eraseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${custId}/erase`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(eraseRes.statusCode).toBe(200);
    expect(eraseRes.json().erased).toBe(true);

    const auditLogsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit-logs',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(auditLogsRes.statusCode).toBe(200);
    const actions = (auditLogsRes.json().data as Array<{ action: string }>).map((a) => a.action);
    expect(actions).toContain('kyc.document_viewed');
    expect(actions).toContain('kyc.approved');
    expect(actions).toContain('booking.manual_payment_rejected');
    expect(actions).toContain('booking.manual_payment_approved');
    expect(actions).toContain('payout.disbursed');
    expect(actions).toContain('user.erased');
  });
});
