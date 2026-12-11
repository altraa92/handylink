import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

describe('T8 — Concurrency: 20 Parallel Booking Race Test', () => {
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

  it('allows exactly 1 booking (201) and rejects 19 (409 SLOT_ALREADY_BOOKED) under 20 parallel requests to the exact same slot', async () => {
    const pool = getTestPool();

    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'race-prov@example.com',
        password: 'StrongPassword123!',
        fullName: 'Popular Cleaner',
        role: 'provider',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const provId = provReg.json().user.id as string;
    const provToken = provReg.json().accessToken as string;

    await pool.query(`UPDATE provider_profiles SET kyc_status = 'approved' WHERE user_id = $1`, [
      provId,
    ]);

    // Available every day 08:00..20:00 UTC
    await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/availability',
      headers: { authorization: `Bearer ${provToken}` },
      payload: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        dayOfWeek: d,
        startMinute: 480,
        endMinute: 1200,
      })),
    });

    const svcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        category: 'cleaning',
        title: 'Hot Slot Deep Clean',
        description: 'High-demand apartment deep cleaning service.',
        priceMinor: 10000,
        durationMinutes: 120,
      },
    });
    const serviceId = svcRes.json().service.id as string;

    // Provision 20 customer tokens directly via JWT + DB insert so setup is fast
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const tokens: string[] = [];
    for (let i = 0; i < 20; i++) {
      const email = `racer-${i}@example.com`;
      const row = await pool.query<{ id: string }>(
        `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
         VALUES ($1, 'customer', $2, 'UTC', true) RETURNING id`,
        [email, `Customer ${i}`],
      );
      tokens.push(signAccessToken({ sub: row.rows[0].id, role: 'customer', email }));
    }

    const targetStart = new Date(Date.now() + 72 * 3600 * 1000);
    targetStart.setUTCHours(12, 0, 0, 0);
    const startsAtUtc = targetStart.toISOString();

    // Fire 20 parallel booking requests simultaneously!
    const responses = await Promise.all(
      tokens.map((token) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/bookings',
          headers: { authorization: `Bearer ${token}` },
          payload: {
            serviceId,
            startsAtUtc,
            customerTimezone: 'UTC',
            tosVersion: '2026-01',
          },
        }),
      ),
    );

    const created = responses.filter((r) => r.statusCode === 201);
    const conflicts = responses.filter((r) => r.statusCode === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
    for (const c of conflicts) {
      expect(c.json().error.code).toBe('SLOT_ALREADY_BOOKED');
    }

    const dbCount = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM bookings WHERE provider_id = $1 AND status = 'held'`,
      [provId],
    );
    expect(Number(dbCount.rows[0].cnt)).toBe(1);
  });
});
