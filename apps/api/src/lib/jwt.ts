import { USER_ROLES, type UserRole } from '@handylink/shared';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

export const REFRESH_COOKIE_NAME = 'hl_refresh';
export const REFRESH_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const ACCESS_TOKEN_EXPIRY = '15m';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  email: string;
}

/** Signs a short-lived (15m) JWT access token. */
export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(
    { sub: payload.sub, role: payload.role, email: payload.email },
    env.JWT_ACCESS_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY },
  );
}

/** Verifies an access token and returns its typed payload or throws 401 UNAUTHORIZED. */
export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded !== 'object' || decoded === null) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token');
    }
    const { sub, role, email } = decoded as Record<string, unknown>;
    if (
      typeof sub !== 'string' ||
      typeof email !== 'string' ||
      typeof role !== 'string' ||
      !(USER_ROLES as readonly string[]).includes(role)
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token payload');
    }
    return { sub, role: role as UserRole, email };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired access token');
  }
}

/** Returns standard HTTP-only refresh cookie serialization options. */
export function getRefreshCookieOptions(): CookieSerializeOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/api/v1/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS,
  };
}

/** Sets the HTTP-only refresh token cookie on the response. */
export function setRefreshCookie(reply: FastifyReply, rawToken: string): void {
  reply.setCookie(REFRESH_COOKIE_NAME, rawToken, getRefreshCookieOptions());
}

/** Clears the HTTP-only refresh token cookie on the response. */
export function clearRefreshCookie(reply: FastifyReply): void {
  const { maxAge: _maxAge, ...clearOpts } = getRefreshCookieOptions();
  reply.clearCookie(REFRESH_COOKIE_NAME, clearOpts);
}
