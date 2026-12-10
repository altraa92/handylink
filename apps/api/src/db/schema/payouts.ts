import { sql } from 'drizzle-orm';
import { char, check, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, money, pk, tstz, updatedAt } from './_common.js';
import { ledgerTransactions } from './ledger.js';
import { users } from './users.js';

export const payouts = pgTable(
  'payouts',
  {
    id: pk(),
    providerId: uuid('provider_id')
      .notNull()
      .references(() => users.id),
    amountMinor: money('amount_minor').notNull(),
    currency: char('currency', { length: 3 }).notNull().default('USD'),
    paymentProvider: text('payment_provider', { enum: ['stripe', 'manual'] }).notNull(),
    externalTransferId: text('external_transfer_id'),
    status: text('status', { enum: ['pending', 'processing', 'paid', 'failed'] })
      .notNull()
      .default('pending'),
    ledgerTransactionId: uuid('ledger_transaction_id').references(() => ledgerTransactions.id),
    paidAt: tstz('paid_at'),
    createdAt: createdAt(),
  },
  (t) => [check('payouts_amount_positive', sql`${t.amountMinor} > 0`)],
);

export const providerSubscriptions = pgTable('provider_subscriptions', {
  id: pk(),
  providerId: uuid('provider_id')
    .notNull()
    .unique()
    .references(() => users.id),
  plan: text('plan', { enum: ['free', 'pro'] })
    .notNull()
    .default('free'),
  scheduledPlan: text('scheduled_plan', { enum: ['free', 'pro'] }),
  status: text('status', { enum: ['active', 'past_due', 'canceled'] })
    .notNull()
    .default('active'),
  paymentProvider: text('payment_provider', { enum: ['stripe', 'manual'] })
    .notNull()
    .default('manual'),
  externalSubscriptionId: text('external_subscription_id'),
  currentPeriodStart: tstz('current_period_start'),
  currentPeriodEnd: tstz('current_period_end'),
  gracePeriodEndsAt: tstz('grace_period_ends_at'),
  graceRemindersSent: integer('grace_reminders_sent').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
