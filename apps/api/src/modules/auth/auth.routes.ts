import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@handylink/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { generateSecureToken, sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import {
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
} from '../../lib/jwt.js';
import {
  forgotPassword,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
  resetPassword,
  verifyEmail,
} from './auth.service.js';
import { handleGoogleUserProfile } from './oauth.service.js';

const OAUTH_STATE_COOKIE = 'hl_oauth_state';
const AUTH_RATE_LIMIT = {
  max: env.NODE_ENV === 'test' ? 10_000 : 20,
  timeWindow: '1 minute',
};

const googleInitQuerySchema = z.strictObject({
  role: z.enum(['customer', 'provider']).optional(),
  isAdultConfirmed: z.enum(['true', 'false']).optional(),
  tosVersion: z.string().min(1).max(32).optional(),
  privacyVersion: z.string().min(1).max(32).optional(),
});

const googleCallbackQuerySchema = z.strictObject({
  code: z.string().min(1),
  state: z.string().min(1),
});

interface OAuthStatePayload {
  nonce: string;
  role?: 'customer' | 'provider';
  isAdultConfirmed?: boolean;
  tosVersion?: string;
  privacyVersion?: string;
}

function getGoogleRedirectUri(): string {
  return env.GOOGLE_CALLBACK_URL ?? `${env.API_URL}/api/v1/auth/google/callback`;
}

/** Authentication, session rotation, password reset, and Google OAuth2 routes. */
export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post('/register', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    const input = registerSchema.parse(req.body);
    const result = await registerUser(input, {
      ipHash: sha256Hex(req.ip),
      userAgent: req.headers['user-agent'] ?? null,
    });
    setRefreshCookie(reply, result.refreshToken);
    return reply.status(201).send({ user: result.user, accessToken: result.accessToken });
  });

  app.post('/verify-email', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req) => {
    const input = verifyEmailSchema.parse(req.body);
    return verifyEmail(input);
  });

  app.post('/login', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    const input = loginSchema.parse(req.body);
    const result = await loginUser(input);
    setRefreshCookie(reply, result.refreshToken);
    return { user: result.user, accessToken: result.accessToken };
  });

  app.post('/refresh', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    const result = await refreshSession(rawRefresh);
    setRefreshCookie(reply, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  });

  app.post('/logout', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    await logoutUser(rawRefresh);
    clearRefreshCookie(reply);
    return { ok: true };
  });

  app.post('/forgot-password', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req) => {
    const input = forgotPasswordSchema.parse(req.body);
    await forgotPassword(input);
    return { ok: true };
  });

  app.post('/reset-password', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req) => {
    const input = resetPasswordSchema.parse(req.body);
    await resetPassword(input, { ipHash: sha256Hex(req.ip) });
    return { ok: true };
  });

  app.get('/google', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    if (!env.GOOGLE_CLIENT_ID) {
      return reply.status(503).send({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Google OAuth is not configured' },
      });
    }

    const query = googleInitQuerySchema.parse(req.query);
    const nonce = generateSecureToken(24);
    const statePayload: OAuthStatePayload = {
      nonce,
      role: query.role,
      isAdultConfirmed: query.isAdultConfirmed === 'true',
      tosVersion: query.tosVersion,
      privacyVersion: query.privacyVersion,
    };

    reply.setCookie(OAUTH_STATE_COOKIE, JSON.stringify(statePayload), {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/api/v1/auth/google',
      maxAge: 600,
      signed: true,
    });

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: getGoogleRedirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      state: nonce,
    });

    return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  });

  app.get('/google/callback', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (req, reply) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return reply.status(503).send({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Google OAuth is not configured' },
      });
    }

    const query = googleCallbackQuerySchema.parse(req.query);
    const rawStateCookie = req.cookies[OAUTH_STATE_COOKIE];
    reply.clearCookie(OAUTH_STATE_COOKIE, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/api/v1/auth/google',
    });

    if (!rawStateCookie) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Missing OAuth state cookie');
    }

    const unsigned = req.unsignCookie(rawStateCookie);
    if (!unsigned.valid || !unsigned.value) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid OAuth state signature');
    }

    let statePayload: OAuthStatePayload;
    try {
      statePayload = JSON.parse(unsigned.value) as OAuthStatePayload;
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Malformed OAuth state cookie');
    }

    if (statePayload.nonce !== query.state) {
      throw new AppError(400, 'VALIDATION_ERROR', 'OAuth state mismatch');
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: query.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: getGoogleRedirectUri(),
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      throw new AppError(401, 'UNAUTHORIZED', 'Failed to exchange Google authorization code');
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing Google access token');
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      throw new AppError(401, 'UNAUTHORIZED', 'Failed to fetch Google user profile');
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
    };

    if (!profile.sub || !profile.email) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Incomplete Google profile');
    }

    const result = await handleGoogleUserProfile({
      googleId: profile.sub,
      email: profile.email,
      fullName: profile.name ?? profile.email,
      role: statePayload.role,
      isAdultConfirmed: statePayload.isAdultConfirmed,
      tosVersion: statePayload.tosVersion,
      privacyVersion: statePayload.privacyVersion,
      ipHash: sha256Hex(req.ip),
      userAgent: req.headers['user-agent'] ?? null,
    });

    setRefreshCookie(reply, result.refreshToken);
    if (req.headers.accept?.includes('application/json')) {
      return { user: result.user, accessToken: result.accessToken };
    }
    return reply.redirect(`${env.APP_URL}/auth/callback`);
  });
};
