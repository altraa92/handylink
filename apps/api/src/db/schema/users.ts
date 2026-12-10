import { boolean, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, tstz, updatedAt } from './_common.js';

export const users = pgTable('users', {
  id: pk(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  googleId: text('google_id').unique(),
  role: text('role', { enum: ['customer', 'provider', 'admin'] }).notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  timezone: text('timezone').notNull().default('UTC'),
  emailVerifiedAt: tstz('email_verified_at'),
  isAdultConfirmed: boolean('is_adult_confirmed').notNull(),
  deletedAt: tstz('deleted_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const authTokens = pgTable('auth_tokens', {
  id: pk(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  type: text('type', { enum: ['email_verify', 'password_reset', 'refresh'] }).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: tstz('expires_at').notNull(),
  usedAt: tstz('used_at'),
  createdAt: createdAt(),
});

export const userConsents = pgTable('user_consents', {
  id: pk(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  docType: text('doc_type', { enum: ['tos', 'privacy', 'contractor_terms', 'age_18'] }).notNull(),
  docVersion: text('doc_version').notNull(),
  ipHash: text('ip_hash'),
  userAgent: text('user_agent'),
  acceptedAt: tstz('accepted_at').notNull().defaultNow(),
});
