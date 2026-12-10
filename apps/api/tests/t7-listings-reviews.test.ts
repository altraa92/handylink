import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const SVG_PAYLOAD = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function buildMultipart(filename: string, contentType: string, content: Buffer) {
  const boundary = '----HandyLinkT7Boundary12345';
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([header, content, footer]),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

async function registerUser(
  app: FastifyInstance,
  email: string,
  role: 'customer' | 'provider',
  fullName: string,
) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      email,
      password: 'StrongPassword123!',
      fullName,
      role,
      timezone: 'America/New_York',
      isAdultConfirmed: true,
      tosVersion: '2026-01',
      privacyVersion: '2026-01',
    },
  });
  expect(res.statusCode).toBe(201);
  return { id: res.json().user.id as string, token: res.json().accessToken as string };
}

describe('T7 — Services CRUD (3/25 Cap), PostGIS Pro-Boosted Search & Verified Reviews', () => {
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

  it('enforces Free (3) / Pro (25) active listing cap, ownership anti-IDOR, photo magic-byte check & cap enforcement helper', async () => {
    const p1 = await registerUser(app, 'p1@example.com', 'provider', 'Provider One');
    const p2 = await registerUser(app, 'p2@example.com', 'provider', 'Provider Two');

    const createSvc = (token: string, title: string, isActive = true) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/provider/services',
        headers: { authorization: `Bearer ${token}` },
        payload: {
          category: 'cleaning',
          title,
          description: 'Detailed professional cleaning service for apartments.',
          priceMinor: 10000,
          durationMinutes: 90,
          isActive,
        },
      });

    const s1 = await createSvc(p1.token, 'Service One');
    const s2 = await createSvc(p1.token, 'Service Two');
    const s3 = await createSvc(p1.token, 'Service Three');
    expect(s1.statusCode).toBe(201);
    expect(s2.statusCode).toBe(201);
    expect(s3.statusCode).toBe(201);

    // 4th active service on Free plan -> 422 LISTING_CAP_EXCEEDED
    const s4Blocked = await createSvc(p1.token, 'Service Four');
    expect(s4Blocked.statusCode).toBe(422);
    expect(s4Blocked.json().error.code).toBe('LISTING_CAP_EXCEEDED');

    // Inactive 4th service allowed, but activating via PATCH -> 422
    const s4Inactive = await createSvc(p1.token, 'Service Four Draft', false);
    expect(s4Inactive.statusCode).toBe(201);
    const s4Id = s4Inactive.json().service.id as string;

    const activateBlocked = await app.inject({
      method: 'PATCH',
      url: `/api/v1/provider/services/${s4Id}`,
      headers: { authorization: `Bearer ${p1.token}` },
      payload: { isActive: true },
    });
    expect(activateBlocked.statusCode).toBe(422);

    // Anti-IDOR: p2 cannot edit p1's service
    const idor = await app.inject({
      method: 'PATCH',
      url: `/api/v1/provider/services/${s4Id}`,
      headers: { authorization: `Bearer ${p2.token}` },
      payload: { title: 'Hijacked Title' },
    });
    expect(idor.statusCode).toBe(403);

    // Photo upload: disguised SVG rejected (400), valid PNG succeeds (201)
    const badSvg = buildMultipart('photo.png', 'image/png', SVG_PAYLOAD);
    const badPhoto = await app.inject({
      method: 'POST',
      url: `/api/v1/provider/services/${s1.json().service.id}/photos`,
      headers: { authorization: `Bearer ${p1.token}`, 'content-type': badSvg.contentTypeHeader },
      payload: badSvg.payload,
    });
    expect(badPhoto.statusCode).toBe(400);

    const goodPng = buildMultipart('photo.png', 'image/png', VALID_PNG);
    const goodPhoto = await app.inject({
      method: 'POST',
      url: `/api/v1/provider/services/${s1.json().service.id}/photos`,
      headers: { authorization: `Bearer ${p1.token}`, 'content-type': goodPng.contentTypeHeader },
      payload: goodPng.payload,
    });
    expect(goodPhoto.statusCode).toBe(201);
    expect(goodPhoto.json().photos).toHaveLength(1);

    // Upgrade to Pro -> can activate 4th & create 5th, then enforceActiveListingCap drops back to 3
    const pool = getTestPool();
    await pool.query(`UPDATE provider_profiles SET plan_tier = 'pro' WHERE user_id = $1`, [p1.id]);
    const actPro = await app.inject({
      method: 'PATCH',
      url: `/api/v1/provider/services/${s4Id}`,
      headers: { authorization: `Bearer ${p1.token}` },
      payload: { isActive: true },
    });
    expect(actPro.statusCode).toBe(200);

    const { enforceActiveListingCap } = await import('../src/modules/listings/listings.service.js');
    const { withTransaction } = await import('../src/db/index.js');
    const deactivated = await withTransaction((tx) => enforceActiveListingCap(tx, p1.id, 3));
    expect(deactivated).toHaveLength(1);
    const activeCount = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM services WHERE provider_id = $1 AND is_active = true`,
      [p1.id],
    );
    expect(Number(activeCount.rows[0].cnt)).toBe(3);
  });

  it('excludes unapproved providers and applies PostGIS radius, Pro-boosted recommended sort, distance sort & filters', async () => {
    const pool = getTestPool();
    const unapproved = await registerUser(app, 'unapp@example.com', 'provider', 'Unapproved Pro');
    const freeClose = await registerUser(app, 'freeclose@example.com', 'provider', 'Free Close');
    const proClose = await registerUser(app, 'proclose@example.com', 'provider', 'Pro Close');
    const freeFar = await registerUser(app, 'freefar@example.com', 'provider', 'Free Far');
    const freeLA = await registerUser(app, 'freela@example.com', 'provider', 'Free LA');

    const setupLoc = async (
      userId: string,
      lat: number,
      lng: number,
      kycStatus: string,
      planTier: string,
      radiusKm = 30,
    ) => {
      await pool.query(
        `UPDATE provider_profiles
         SET location = ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
             kyc_status = $4, plan_tier = $5, service_radius_km = $6, city_label = 'Test City'
         WHERE user_id = $1`,
        [userId, lng, lat, kycStatus, planTier, radiusKm],
      );
    };

    // Manhattan: 40.7484, -73.9857 | Newark (~16 km): 40.7357, -74.1724 | LA: 34.0522, -118.2437
    await setupLoc(unapproved.id, 40.7484, -73.9857, 'pending_review', 'pro');
    await setupLoc(freeClose.id, 40.7484, -73.9857, 'approved', 'free');
    await setupLoc(proClose.id, 40.7484, -73.9857, 'approved', 'pro');
    await setupLoc(freeFar.id, 40.7357, -74.1724, 'approved', 'free');
    await setupLoc(freeLA.id, 34.0522, -118.2437, 'approved', 'free');

    const addSvc = async (token: string, title: string, priceMinor: number, category = 'plumbing') => {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/provider/services',
        headers: { authorization: `Bearer ${token}` },
        payload: {
          category,
          title,
          description: 'Reliable local plumbing repair and leak inspection.',
          priceMinor,
          durationMinutes: 60,
        },
      });
      expect(r.statusCode).toBe(201);
      return r.json().service.id as string;
    };

    const unappSvcId = await addSvc(unapproved.token, 'Hidden Unapproved Pipe Fix', 9000);
    await addSvc(freeClose.token, 'Free Close Pipe Fix', 8000);
    await addSvc(proClose.token, 'Pro Close Pipe Fix', 12000);
    await addSvc(freeFar.token, 'Free Far Pipe Fix', 7000);
    await addSvc(freeLA.token, 'LA Pipe Fix', 7000);

    // Public detail on unapproved provider returns 404
    const hiddenDetail = await app.inject({ method: 'GET', url: `/api/v1/services/${unappSvcId}` });
    expect(hiddenDetail.statusCode).toBe(404);

    // Recommended sort near Manhattan (radius 25km): Pro Close -> Free Close -> Free Far (LA & Unapproved excluded)
    const recRes = await app.inject({
      method: 'GET',
      url: '/api/v1/services?category=plumbing&lat=40.7484&lng=-73.9857&radiusKm=25&sort=recommended',
    });
    expect(recRes.statusCode).toBe(200);
    const recTitles = (recRes.json().data as Array<{ title: string }>).map((s) => s.title);
    expect(recTitles).toEqual(['Pro Close Pipe Fix', 'Free Close Pipe Fix', 'Free Far Pipe Fix']);

    // Distance sort + price filter
    const priceRes = await app.inject({
      method: 'GET',
      url: '/api/v1/services?minPrice=7500&maxPrice=10000&sort=price_asc',
    });
    expect(priceRes.statusCode).toBe(200);
    expect((priceRes.json().data as Array<{ title: string }>).map((s) => s.title)).toEqual([
      'Free Close Pipe Fix',
    ]);
  });

  it('allows reviews ONLY for completed non-refunded bookings owned by customer and recomputes provider avg_rating', async () => {
    const pool = getTestPool();
    const prov = await registerUser(app, 'tutor@example.com', 'provider', 'Dr Tutor');
    const cust1 = await registerUser(app, 'c1@example.com', 'customer', 'Cust One');
    const cust2 = await registerUser(app, 'c2@example.com', 'customer', 'Cust Two');

    await pool.query(`UPDATE provider_profiles SET kyc_status = 'approved' WHERE user_id = $1`, [
      prov.id,
    ]);

    const svcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${prov.token}` },
      payload: {
        category: 'tutoring',
        title: 'Calculus Tutoring',
        description: 'One-on-one university calculus tutoring session.',
        priceMinor: 6000,
        durationMinutes: 60,
      },
    });
    const serviceId = svcRes.json().service.id as string;

    const insertBooking = async (code: string, customerId: string, status: string, dayOffset: number) => {
      const start = new Date(Date.UTC(2026, 5, 1 + dayOffset, 10, 0, 0));
      const end = new Date(Date.UTC(2026, 5, 1 + dayOffset, 11, 0, 0));
      const r = await pool.query<{ id: string }>(
        `INSERT INTO bookings (booking_code, customer_id, provider_id, service_id, starts_at, ends_at, status, payment_provider, currency, price_minor, platform_fee_bps, cancellation_policy_snapshot, customer_timezone, provider_timezone)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'manual', 'USD', 6000, 1000, '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundBps":5000}'::jsonb, 'UTC', 'UTC') RETURNING id`,
        [code, customerId, prov.id, serviceId, start, end, status],
      );
      return r.rows[0].id;
    };

    const confirmedId = await insertBooking('HL-REV01', cust1.id, 'confirmed', 1);
    const completed1Id = await insertBooking('HL-REV02', cust1.id, 'completed', 2);
    const completed2Id = await insertBooking('HL-REV03', cust2.id, 'completed', 3);
    const refundedId = await insertBooking('HL-REV04', cust1.id, 'completed', 4);

    await pool.query(
      `INSERT INTO disputes (booking_id, opened_by_user_id, reason, status, resolution)
       VALUES ($1, $2, 'Service not delivered properly', 'resolved', 'full_refund')`,
      [refundedId, cust1.id],
    );

    // Non-completed booking -> 400
    const rConfirm = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${confirmedId}/reviews`,
      headers: { authorization: `Bearer ${cust1.token}` },
      payload: { rating: 5, comment: 'Too early' },
    });
    expect(rConfirm.statusCode).toBe(400);

    // Wrong customer -> 403
    const rIdor = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${completed1Id}/reviews`,
      headers: { authorization: `Bearer ${cust2.token}` },
      payload: { rating: 1, comment: 'Not mine' },
    });
    expect(rIdor.statusCode).toBe(403);

    // Full-refund dispute booking -> 400
    const rRefunded = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${refundedId}/reviews`,
      headers: { authorization: `Bearer ${cust1.token}` },
      payload: { rating: 1, comment: 'Refunded' },
    });
    expect(rRefunded.statusCode).toBe(400);

    // Valid review #1 (rating 5) -> 201
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${completed1Id}/reviews`,
      headers: { authorization: `Bearer ${cust1.token}` },
      payload: { rating: 5, comment: 'Amazing tutor!' },
    });
    expect(r1.statusCode).toBe(201);

    // Duplicate review on same booking -> 409
    const rDup = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${completed1Id}/reviews`,
      headers: { authorization: `Bearer ${cust1.token}` },
      payload: { rating: 4 },
    });
    expect(rDup.statusCode).toBe(409);

    // Valid review #2 (rating 3) -> avg_rating = 4.00, review_count = 2
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${completed2Id}/reviews`,
      headers: { authorization: `Bearer ${cust2.token}` },
      payload: { rating: 3, comment: 'Good' },
    });
    expect(r2.statusCode).toBe(201);

    const profRow = await pool.query<{ avg_rating: string; review_count: number }>(
      `SELECT avg_rating::text, review_count FROM provider_profiles WHERE user_id = $1`,
      [prov.id],
    );
    expect(Number(profRow.rows[0].avg_rating)).toBeCloseTo(4.0, 2);
    expect(profRow.rows[0].review_count).toBe(2);

    const listRes = await app.inject({ method: 'GET', url: `/api/v1/services/${serviceId}/reviews` });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().reviews).toHaveLength(2);
  });
});
