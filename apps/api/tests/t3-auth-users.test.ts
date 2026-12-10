import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

async function clearMailpit(): Promise<void> {
  await fetch('http://127.0.0.1:8025/api/v1/messages', { method: 'DELETE' }).catch(() => {});
}

async function getLatestEmailTextFor(recipient: string): Promise<string> {
  const listRes = await fetch('http://127.0.0.1:8025/api/v1/messages');
  const list = (await listRes.json()) as {
    messages: Array<{ ID: string; To: Array<{ Address: string }> }>;
  };
  const msg = list.messages.find((m) =>
    m.To.some((t) => t.Address.toLowerCase() === recipient.toLowerCase()),
  );
  if (!msg) throw new Error(`No Mailpit message found for ${recipient}`);
  const detailRes = await fetch(`http://127.0.0.1:8025/api/v1/message/${msg.ID}`);
  const detail = (await detailRes.json()) as { Text: string; HTML: string };
  return `${detail.Text || ''}\n${detail.HTML || ''}`;
}

function extractTokenFromEmail(body: string): string {
  const m = body.match(/token=([A-Za-z0-9_-]{24,})/);
  if (!m?.[1]) throw new Error(`Could not find token=<...> in email body: ${body}`);
  return m[1];
}

function extractCookie(setCookieHeader: string | string[] | undefined, name: string): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = list.find((c) => c.startsWith(`${name}=`));
  if (!match) throw new Error(`Missing cookie ${name}`);
  return match.split(';')[0];
}

describe('T3 — Auth, RBAC, 18+ Consents, Email Verify/Reset, Google OAuth2, PII Erasure & Notifications', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  beforeEach(async () => {
    await resetDatabase();
    await clearMailpit();
  });

  afterAll(async () => {
    if (app) await app.close();
    await closeTestResources();
  });

  it('enforces 18+ age gate, blocks admin self-signup, hashes passwords with Argon2id, and records versioned consents', async () => {
    const minorRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'minor@example.com',
        password: 'StrongPassword123!',
        fullName: 'Minor User',
        role: 'customer',
        timezone: 'America/New_York',
        isAdultConfirmed: false,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    expect(minorRes.statusCode).toBe(400);

    const adminSignupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'sneaky@example.com',
        password: 'StrongPassword123!',
        fullName: 'Sneaky Admin',
        role: 'admin',
        timezone: 'UTC',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    expect(adminSignupRes.statusCode).toBe(400);

    const okRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'user-agent': 'HandyLinkTest/1.0' },
      payload: {
        email: 'provider@example.com',
        password: 'StrongPassword123!',
        fullName: 'Alice Plumber',
        role: 'provider',
        timezone: 'America/New_York',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    expect(okRes.statusCode).toBe(201);
    const body = okRes.json();
    expect(body.accessToken).toBeTruthy();
    expect(body.user.email).toBe('provider@example.com');
    expect(body.user.passwordHash).toBeUndefined();

    // Refresh cookie must be HttpOnly + SameSite=Lax
    const setCookie = okRes.headers['set-cookie'];
    const cookieStr = Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie ?? '');
    expect(cookieStr).toContain('hl_refresh=');
    expect(cookieStr.toLowerCase()).toContain('httponly');
    expect(cookieStr.toLowerCase()).toContain('samesite=lax');

    // Duplicate email -> 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'PROVIDER@example.com',
        password: 'StrongPassword123!',
        fullName: 'Dup Provider',
        role: 'provider',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    expect(dupRes.statusCode).toBe(409);

    const pool = getTestPool();
    const userRow = await pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = $1`,
      [body.user.id],
    );
    expect(userRow.rows[0].password_hash).toMatch(/^\$argon2id\$/);

    const consents = await pool.query<{ doc_type: string; doc_version: string; ip_hash: string }>(
      `SELECT doc_type, doc_version, ip_hash FROM user_consents WHERE user_id = $1`,
      [body.user.id],
    );
    const docTypes = consents.rows.map((r) => r.doc_type).sort();
    expect(docTypes).toEqual(['age_18', 'privacy', 'tos']);
    expect(consents.rows.every((r) => r.ip_hash && r.ip_hash.length === 64)).toBe(true);

    // Provider profile & default Free subscription created automatically
    const prof = await pool.query(`SELECT user_id FROM provider_profiles WHERE user_id = $1`, [
      body.user.id,
    ]);
    expect(prof.rowCount).toBe(1);
    const sub = await pool.query<{ plan: string }>(
      `SELECT plan FROM provider_subscriptions WHERE provider_id = $1`,
      [body.user.id],
    );
    expect(sub.rows[0]?.plan).toBe('free');
  });

  it('verifies email with single-use token from Mailpit, rotates refresh cookies, and resets password', async () => {
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'jane@example.com',
        password: 'InitialPassword123!',
        fullName: 'Jane Customer',
        role: 'customer',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    expect(regRes.statusCode).toBe(201);
    const cookie1 = extractCookie(regRes.headers['set-cookie'], 'hl_refresh');

    // Verify email using real Mailpit email token
    const verifyBody = await getLatestEmailTextFor('jane@example.com');
    const verifyToken = extractTokenFromEmail(verifyBody);

    const v1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      payload: { token: verifyToken },
    });
    expect(v1.statusCode).toBe(200);
    expect(v1.json().verified).toBe(true);

    // Replaying single-use verify token MUST fail
    const v2 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      payload: { token: verifyToken },
    });
    expect(v2.statusCode).toBe(400);

    // Refresh cookie rotation: cookie1 works once, returns cookie2, replaying cookie1 fails 401
    const r1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: cookie1 },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().accessToken).toBeTruthy();
    const cookie2 = extractCookie(r1.headers['set-cookie'], 'hl_refresh');
    expect(cookie2).not.toBe(cookie1);

    const replayRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: cookie1 },
    });
    expect(replayRefresh.statusCode).toBe(401);

    // Forgot password & reset password (single-use)
    await clearMailpit();
    const forgotNonExistent = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { email: 'nobody@example.com' },
    });
    expect(forgotNonExistent.statusCode).toBe(200);

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { email: 'jane@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);

    const resetEmail = await getLatestEmailTextFor('jane@example.com');
    const resetToken = extractTokenFromEmail(resetEmail);

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: resetToken, password: 'NewStrongPassword456!' },
    });
    expect(resetRes.statusCode).toBe(200);

    // Replaying reset token fails
    const resetReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: resetToken, password: 'AnotherPassword789!' },
    });
    expect(resetReplay.statusCode).toBe(400);

    // Old password fails, new password succeeds, old refresh cookie2 revoked
    const oldLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'jane@example.com', password: 'InitialPassword123!' },
    });
    expect(oldLogin.statusCode).toBe(401);

    const revokedRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: cookie2 },
    });
    expect(revokedRefresh.statusCode).toBe(401);

    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'jane@example.com', password: 'NewStrongPassword456!' },
    });
    expect(newLogin.statusCode).toBe(200);
    expect(newLogin.json().accessToken).toBeTruthy();
  });

  it('enforces notification ownership (anti-IDOR) and Google OAuth user provisioning', async () => {
    const u1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'user1@example.com',
        password: 'StrongPassword123!',
        fullName: 'User One',
        role: 'customer',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const u2 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'user2@example.com',
        password: 'StrongPassword123!',
        fullName: 'User Two',
        role: 'customer',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const token1 = u1.json().accessToken as string;
    const token2 = u2.json().accessToken as string;
    const user1Id = u1.json().user.id as string;

    const { createNotification } = await import(
      '../src/modules/notifications/notifications.service.js'
    );
    const { db } = await import('../src/db/index.js');
    const notif = await createNotification(db, {
      userId: user1Id,
      type: 'booking.confirmed',
      title: 'Booking confirmed',
      body: 'Your cleaner is booked.',
    });

    // Unauthenticated rejected
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/notifications' });
    expect(unauth.statusCode).toBe(401);

    // Owner lists notifications
    const list1 = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: { authorization: `Bearer ${token1}` },
    });
    expect(list1.statusCode).toBe(200);
    expect(list1.json().notifications).toHaveLength(1);

    // IDOR: user2 cannot mark user1's notification read
    const idor = await app.inject({
      method: 'PATCH',
      url: `/api/v1/notifications/${notif.id}/read`,
      headers: { authorization: `Bearer ${token2}` },
    });
    expect(idor.statusCode).toBe(403);

    // Owner can mark read
    const readOk = await app.inject({
      method: 'PATCH',
      url: `/api/v1/notifications/${notif.id}/read`,
      headers: { authorization: `Bearer ${token1}` },
    });
    expect(readOk.statusCode).toBe(200);
    expect(readOk.json().notification.readAt).toBeTruthy();

    // Google OAuth profile provisioning + account linking
    const { handleGoogleUserProfile } = await import('../src/modules/auth/oauth.service.js');
    const gUser = await handleGoogleUserProfile({
      googleId: 'google-sub-12345',
      email: 'oauth-user@example.com',
      fullName: 'OAuth Jane',
      role: 'customer',
      isAdultConfirmed: true,
      tosVersion: '2026-01',
      privacyVersion: '2026-01',
    });
    expect(gUser.user.email).toBe('oauth-user@example.com');
    expect(gUser.accessToken).toBeTruthy();

    // Subsequent login with same googleId returns same user
    const gUser2 = await handleGoogleUserProfile({
      googleId: 'google-sub-12345',
      email: 'oauth-user@example.com',
      fullName: 'OAuth Jane',
      role: 'customer',
      isAdultConfirmed: true,
      tosVersion: '2026-01',
      privacyVersion: '2026-01',
    });
    expect(gUser2.user.id).toBe(gUser.user.id);
  });

  it('pseudonymizes PII on DELETE /api/v1/users/me while preserving user FK and writing audit_logs', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'erase-me@example.com',
        password: 'StrongPassword123!',
        fullName: 'Sensitive Name',
        role: 'customer',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      },
    });
    const { user, accessToken } = reg.json();
    const refreshCookie = extractCookie(reg.headers['set-cookie'], 'hl_refresh');

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().erased).toBe(true);

    // Row still exists for financial FK retention, but PII is scrubbed
    const pool = getTestPool();
    const row = await pool.query<{
      email: string;
      full_name: string;
      password_hash: string | null;
      deleted_at: Date | null;
    }>(`SELECT email, full_name, password_hash, deleted_at FROM users WHERE id = $1`, [user.id]);
    expect(row.rowCount).toBe(1);
    expect(row.rows[0].email).toBe(`deleted_${user.id}@anonymized.local`);
    expect(row.rows[0].full_name).not.toContain('Sensitive');
    expect(row.rows[0].password_hash).toBeNull();
    expect(row.rows[0].deleted_at).not.toBeNull();

    // Audit log recorded
    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE target_id = $1 AND action = 'user.erased'`,
      [user.id],
    );
    expect(audit.rowCount).toBe(1);

    // Existing JWT & refresh cookie & login are all rejected
    const meAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(meAfter.statusCode).toBe(401);

    const refreshAfter = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie: refreshCookie },
    });
    expect(refreshAfter.statusCode).toBe(401);
  });
});
