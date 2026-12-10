import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

// Minimal valid magic-byte buffers
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const SVG_PAYLOAD = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const ELF_EXE = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);

function buildMultipart(
  filename: string,
  contentType: string,
  content: Buffer,
  fieldName = 'file',
): { payload: Buffer; contentTypeHeader: string } {
  const boundary = '----HandyLinkBoundary987654321';
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([header, content, footer]),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('T6 — S3 Magic-Byte Security, Timezone Utils, Provider Onboarding & KYC', () => {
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

  it('validates magic bytes strictly (allows JPEG/PNG/WebP/PDF, blocks SVG/exe & enforces 5MB/10MB caps)', async () => {
    const s3 = await import('../src/lib/s3.js');

    expect(s3.detectAndValidateUpload(VALID_PNG)).toEqual({ mimeType: 'image/png', extension: 'png' });
    expect(s3.detectAndValidateUpload(VALID_JPEG)).toEqual({ mimeType: 'image/jpeg', extension: 'jpg' });
    expect(s3.detectAndValidateUpload(VALID_WEBP)).toEqual({ mimeType: 'image/webp', extension: 'webp' });
    expect(s3.detectAndValidateUpload(VALID_PDF, { allowPdf: true })).toEqual({
      mimeType: 'application/pdf',
      extension: 'pdf',
    });

    // PDF blocked when allowPdf is false
    expect(() => s3.detectAndValidateUpload(VALID_PDF, { allowPdf: false })).toThrow();
    // SVG and ELF executables ALWAYS blocked
    expect(() => s3.detectAndValidateUpload(SVG_PAYLOAD, { allowPdf: true })).toThrow();
    expect(() => s3.detectAndValidateUpload(ELF_EXE, { allowPdf: true })).toThrow();
    expect(() => s3.detectAndValidateUpload(Buffer.alloc(0), { allowPdf: true })).toThrow();

    // Size limits: >5MB image rejected, >10MB PDF rejected
    const hugePng = Buffer.concat([VALID_PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    expect(() => s3.detectAndValidateUpload(hugePng)).toThrow();
    const hugePdf = Buffer.concat([VALID_PDF, Buffer.alloc(10 * 1024 * 1024 + 10)]);
    expect(() => s3.detectAndValidateUpload(hugePdf, { allowPdf: true })).toThrow();

    // Real S3/VersityGW private upload, 60s presigned GET fetch, and delete
    const uploaded = await s3.uploadPrivateFile(VALID_PNG, 'test-kyc', { allowPdf: true });
    expect(uploaded.key).toMatch(/^test-kyc\/.+\.png$/);
    const signedUrl = await s3.getPresignedPrivateUrl(uploaded.key, 60);
    const fetched = await fetch(signedUrl);
    expect(fetched.status).toBe(200);
    const downloaded = Buffer.from(await fetched.arrayBuffer());
    expect(downloaded.equals(VALID_PNG)).toBe(true);
    await s3.deletePrivateObject(uploaded.key);
  });

  it('expands weekly availability in provider IANA timezone across midnight and subtracts blackouts accurately', async () => {
    const time = await import('../src/lib/time.js');

    // Monday 22:00..24:00 (1320..1440) and Tuesday 00:00..02:00 (0..120) in America/New_York (EDT = UTC-4 in June)
    const rules = [
      { dayOfWeek: 1, startMinute: 1320, endMinute: 1440 },
      { dayOfWeek: 2, startMinute: 0, endMinute: 120 },
    ];
    // 2026-06-01 is Monday
    const fromUtc = new Date('2026-06-02T00:00:00Z');
    const toUtc = new Date('2026-06-02T08:00:00Z');

    const expanded = time.expandWeeklyAvailabilityToUtcIntervals(
      rules,
      'America/New_York',
      fromUtc,
      toUtc,
    );
    // 22:00 EDT Monday = 02:00Z Tuesday; 02:00 EDT Tuesday = 06:00Z Tuesday (merged contiguous 4h window!)
    expect(expanded).toEqual([
      {
        startMs: Date.parse('2026-06-02T02:00:00Z'),
        endMs: Date.parse('2026-06-02T06:00:00Z'),
      },
    ]);

    // Subtract 1h blackout [03:00Z, 04:00Z)
    const free = time.subtractBlockedIntervals(expanded, [
      {
        startMs: Date.parse('2026-06-02T03:00:00Z'),
        endMs: Date.parse('2026-06-02T04:00:00Z'),
      },
    ]);
    expect(free).toHaveLength(2);
    const slots = time.generateBookableSlots(free, 60, 60);
    expect(slots).toEqual([
      { startsAtUtc: '2026-06-02T02:00:00.000Z', endsAtUtc: '2026-06-02T03:00:00.000Z' },
      { startsAtUtc: '2026-06-02T04:00:00.000Z', endsAtUtc: '2026-06-02T05:00:00.000Z' },
      { startsAtUtc: '2026-06-02T05:00:00.000Z', endsAtUtc: '2026-06-02T06:00:00.000Z' },
    ]);
  });

  it('handles provider onboarding, PostGIS location, weekly availability, blackouts, RBAC & private KYC upload/review', async () => {
    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'plumber@example.com',
        password: 'StrongPassword123!',
        fullName: 'Mario Plumber',
        role: 'provider',
        timezone: 'America/New_York',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const provToken = provReg.json().accessToken as string;
    const provId = provReg.json().user.id as string;

    const custReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'cust@example.com',
        password: 'StrongPassword123!',
        fullName: 'Regular Customer',
        role: 'customer',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const custToken = custReg.json().accessToken as string;

    // Customer blocked from provider endpoints (403)
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/providers/dashboard',
      headers: { authorization: `Bearer ${custToken}` },
    });
    expect(forbidden.statusCode).toBe(403);

    // Update profile with PostGIS coordinates
    const profRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/profile',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        bio: 'Licensed master plumber with 10 years experience.',
        cityLabel: 'Manhattan, NY',
        lat: 40.7484,
        lng: -73.9857,
        serviceRadiusKm: 20,
        cancellationPolicy: { fullRefundHours: 48, partialRefundHours: 24, partialRefundBps: 5000 },
      },
    });
    expect(profRes.statusCode).toBe(200);
    expect(profRes.json().profile.lat).toBeCloseTo(40.7484, 3);
    expect(profRes.json().profile.lng).toBeCloseTo(-73.9857, 3);

    // Set weekly availability & blackout exception
    const availRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/availability',
      headers: { authorization: `Bearer ${provToken}` },
      payload: [
        { dayOfWeek: 1, startMinute: 540, endMinute: 1020 },
        { dayOfWeek: 3, startMinute: 540, endMinute: 1020 },
      ],
    });
    expect(availRes.statusCode).toBe(200);

    const excRes = await app.inject({
      method: 'POST',
      url: '/api/v1/providers/availability/exceptions',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        startsAtUtc: '2026-07-04T00:00:00Z',
        endsAtUtc: '2026-07-05T00:00:00Z',
        reason: 'Holiday',
      },
    });
    expect(excRes.statusCode).toBe(201);

    // Manual KYC upload: disguised SVG with .png filename MUST return 400!
    const badSvg = buildMultipart('id-card.png', 'image/png', SVG_PAYLOAD);
    const badKyc = await app.inject({
      method: 'POST',
      url: '/api/v1/providers/kyc/manual-upload',
      headers: {
        authorization: `Bearer ${provToken}`,
        'content-type': badSvg.contentTypeHeader,
      },
      payload: badSvg.payload,
    });
    expect(badKyc.statusCode).toBe(400);

    // Valid PNG KYC upload succeeds & stores in private bucket
    const goodPng = buildMultipart('passport.png', 'image/png', VALID_PNG);
    const goodKyc = await app.inject({
      method: 'POST',
      url: '/api/v1/providers/kyc/manual-upload',
      headers: {
        authorization: `Bearer ${provToken}`,
        'content-type': goodPng.contentTypeHeader,
      },
      payload: goodPng.payload,
    });
    expect(goodKyc.statusCode).toBe(200);
    expect(goodKyc.json().kycStatus).toBe('pending_review');

    // Admin presigned doc view + approval logs audit & sets 7-day purge deadline
    const pool = getTestPool();
    const adminRow = await pool.query<{ id: string }>(
      `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
       VALUES ('admin@example.com', 'admin', 'Admin User', 'UTC', true) RETURNING id`,
    );
    const adminId = adminRow.rows[0].id;

    const { getKycDocumentPresignedUrl, reviewProviderKyc } = await import(
      '../src/modules/providers/providers.service.js'
    );
    const viewed = await getKycDocumentPresignedUrl(provId, adminId, 'hash123');
    expect(viewed.expiresInSeconds).toBe(60);
    expect(viewed.url).toContain('handylink-private');

    await reviewProviderKyc(provId, adminId, { decision: 'approved' }, 'hash123');
    const updated = await pool.query<{ kyc_status: string; kyc_doc_purge_at: Date | null }>(
      `SELECT kyc_status, kyc_doc_purge_at FROM provider_profiles WHERE user_id = $1`,
      [provId],
    );
    expect(updated.rows[0].kyc_status).toBe('approved');
    expect(updated.rows[0].kyc_doc_purge_at).not.toBeNull();

    const audits = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE target_id = $1 ORDER BY created_at ASC`,
      [provId],
    );
    const actions = audits.rows.map((a) => a.action);
    expect(actions).toContain('kyc.document_viewed');
    expect(actions).toContain('kyc.approved');

    // Dashboard returns full state
    const dash = await app.inject({
      method: 'GET',
      url: '/api/v1/providers/dashboard',
      headers: { authorization: `Bearer ${provToken}` },
    });
    expect(dash.statusCode).toBe(200);
    expect(dash.json().profile.kycStatus).toBe('approved');
    expect(dash.json().weeklyAvailability).toHaveLength(2);
    expect(dash.json().exceptions).toHaveLength(1);
  });
});
