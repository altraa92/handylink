import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

describe('T8 — Cross-Timezone & Midnight-Crossing Booking Engine', () => {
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

  it('handles provider in America/New_York and customer in Africa/Lagos across midnight with zero UTC drift', async () => {
    const pool = getTestPool();

    const provReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'ny-prov@example.com',
        password: 'StrongPassword123!',
        fullName: 'NY Night Owl',
        role: 'provider',
        timezone: 'America/New_York',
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
        email: 'lagos-cust@example.com',
        password: 'StrongPassword123!',
        fullName: 'Lagos Customer',
        role: 'customer',
        timezone: 'Africa/Lagos',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const custToken = custReg.json().accessToken as string;

    await pool.query(`UPDATE provider_profiles SET kyc_status = 'approved' WHERE user_id = $1`, [
      provId,
    ]);

    // Monday 22:00..24:00 EDT & Tuesday 00:00..02:00 EDT in America/New_York
    // Pick a future Monday in summer (EDT = UTC-4): 2027-06-07 is Monday
    // 23:00 EDT Mon 2027-06-07 = 2027-06-08T03:00:00Z = 04:00 WAT Tue 2027-06-08 in Africa/Lagos
    await app.inject({
      method: 'PUT',
      url: '/api/v1/providers/availability',
      headers: { authorization: `Bearer ${provToken}` },
      payload: [
        { dayOfWeek: 1, startMinute: 1320, endMinute: 1440 },
        { dayOfWeek: 2, startMinute: 0, endMinute: 120 },
      ],
    });

    const svcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/provider/services',
      headers: { authorization: `Bearer ${provToken}` },
      payload: {
        category: 'electrical',
        title: 'Emergency Midnight Inspection',
        description: '2-hour late-night electrical safety inspection.',
        priceMinor: 15000,
        durationMinutes: 120,
      },
    });
    const serviceId = svcRes.json().service.id as string;

    // Customer queries slots for 2027-06-08 in Africa/Lagos
    const slotsRes = await app.inject({
      method: 'GET',
      url: `/api/v1/providers/${provId}/slots?serviceId=${serviceId}&date=2027-06-08&tz=Africa/Lagos`,
    });
    expect(slotsRes.statusCode).toBe(200);
    const slots = slotsRes.json().slots as Array<{ startsAtUtc: string; endsAtUtc: string }>;
    expect(
      slots.some(
        (s) =>
          s.startsAtUtc === '2027-06-08T03:00:00.000Z' &&
          s.endsAtUtc === '2027-06-08T05:00:00.000Z',
      ),
    ).toBe(true);

    // Book the midnight-crossing 2h slot: 23:00 NY -> 01:00 NY next day
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId,
        startsAtUtc: '2027-06-08T03:00:00Z',
        customerTimezone: 'Africa/Lagos',
        tosVersion: '2026-01',
      },
    });
    expect(bookRes.statusCode).toBe(201);
    const b = bookRes.json().booking;
    expect(new Date(b.startsAt).toISOString()).toBe('2027-06-08T03:00:00.000Z');
    expect(new Date(b.endsAt).toISOString()).toBe('2027-06-08T05:00:00.000Z');
    expect(b.customerTimezone).toBe('Africa/Lagos');
    expect(b.providerTimezone).toBe('America/New_York');

    // Re-querying slots now excludes the booked window & overlapping starts
    const slotsAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/providers/${provId}/slots?serviceId=${serviceId}&date=2027-06-08&tz=Africa/Lagos`,
    });
    const afterStarts = (slotsAfter.json().slots as Array<{ startsAtUtc: string }>).map(
      (s) => s.startsAtUtc,
    );
    expect(afterStarts).not.toContain('2027-06-08T03:00:00.000Z');
    expect(afterStarts).not.toContain('2027-06-08T04:00:00.000Z');

    // Booking outside availability window -> 400
    const outOfAvail = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}` },
      payload: {
        serviceId,
        startsAtUtc: '2027-06-08T14:00:00Z',
        customerTimezone: 'Africa/Lagos',
        tosVersion: '2026-01',
      },
    });
    expect(outOfAvail.statusCode).toBe(400);
  });
});
