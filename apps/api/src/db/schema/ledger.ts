import { sql } from 'drizzle-orm';
import { char, check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, money, pk } from './_common.js';
import { users } from './users.js';

export const ledgerAccounts = pgTable('ledger_accounts', {
  id: pk(),
  code: text('code').notNull().unique(),
  type: text('type', { enum: ['asset', 'liability', 'equity', 'revenue', 'expense'] }).notNull(),
  ownerUserId: uuid('owner_user_id').references(() => users.id),
  currency: char('currency', { length: 3 }).notNull().default('USD'),
  createdAt: createdAt(),
});

// Append-only (DB triggers); balance enforced by deferred constraint trigger on ledger_entries.
export const ledgerTransactions = pgTable('ledger_transactions', {
  id: pk(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  referenceType: text('reference_type', {
    enum: [
      'booking_capture',
      'escrow_release',
      'refund',
      'payout',
      'subscription',
      'dispute_resolution',
      'dispute_writeoff',
      'transfer_reversal',
    ],
  }).notNull(),
  referenceId: uuid('reference_id').notNull(),
  description: text('description').notNull(),
  createdAt: createdAt(),
});

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: pk(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => ledgerTransactions.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => ledgerAccounts.id),
    direction: text('direction', { enum: ['debit', 'credit'] }).notNull(),
    amountMinor: money('amount_minor').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('ledger_entries_amount_positive', sql`${t.amountMinor} > 0`),
    index('ledger_entries_transaction_idx').on(t.transactionId),
    index('ledger_entries_account_idx').on(t.accountId),
  ],
);
