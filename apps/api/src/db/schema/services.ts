import { sql } from 'drizzle-orm';
import { boolean, char, check, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, money, pk, updatedAt } from './_common.js';
import { users } from './users.js';

export const services = pgTable(
  'services',
  {
    id: pk(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    category: text('category', {
      enum: ['cleaning', 'plumbing', 'electrical', 'tutoring'],
    }).notNull(),
    title: text('title').notNull(),
    description: text('description'),
    priceMinor: money('price_minor').notNull(),
    currency: char('currency', { length: 3 }).notNull().default('USD'),
    durationMinutes: integer('duration_minutes').notNull(),
    photosJson: jsonb('photos_json')
      .notNull()
      .default(sql`'[]'::jsonb`),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('services_price_positive', sql`${t.priceMinor} > 0`),
    check(
      'services_duration_range',
      sql`${t.durationMinutes} >= 15 AND ${t.durationMinutes} <= 720`,
    ),
  ],
);
