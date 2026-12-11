import { and, desc, eq, isNull } from 'drizzle-orm';
import { DateTime } from 'luxon';
import { disbursePayoutSchema, formatMinorUsd } from '@handylink/shared';
import type { DisbursePayoutInput } from '@handylink/shared';
import { env } from '../../config/env.js';
import { db, withTransaction } from '../../db/index.js';
import { ledgerAccounts, ledgerEntries, ledgerTransactions } from '../../db/schema/ledger.js';
import { payouts } from '../../db/schema/payouts.js';
import { providerProfiles } from '../../db/schema/providers.js';
import { users } from '../../db/schema/users.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import {
  getProviderPayableBalanceMinor,
  postProviderPayout,
  providerPayableCode,
} from '../ledger/ledger.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getPaymentProvider } from '../payments/factory.js';
import type { PaymentProvider } from '../payments/provider.interface.js';

export type PayoutRecord = typeof payouts.$inferSelect;

/**
 * Renders a single CSV cell. Formula-looking values are neutralized with a
 * leading apostrophe, and cells containing delimiters/quotes/newlines are
 * quoted with doubled inner quotes.
 */
export function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[,"\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export interface ProviderPayoutOverview {
  providerId: string;
  currency: string;
  payableBalanceMinor: number;
  isNegativeBalance: boolean;
  payouts: PayoutRecord[];
}

/** Provider-facing payable balance (which may be negative) plus payout history. */
export async function getProviderPayoutOverview(
  providerId: string,
): Promise<ProviderPayoutOverview> {
  const payableBalanceMinor = await getProviderPayableBalanceMinor(db, providerId);
  const payoutRows = await db
    .select()
    .from(payouts)
    .where(eq(payouts.providerId, providerId))
    .orderBy(desc(payouts.createdAt));

  return {
    providerId,
    currency: env.DEFAULT_CURRENCY,
    payableBalanceMinor,
    isNegativeBalance: payableBalanceMinor < 0,
    payouts: payoutRows,
  };
}

/** Chronological ledger statement for the provider's payable account as CSV. */
export async function generateProviderStatementCsv(providerId: string): Promise<string> {
  const rows = await db
    .select({
      createdAt: ledgerEntries.createdAt,
      transactionId: ledgerEntries.transactionId,
      referenceType: ledgerTransactions.referenceType,
      description: ledgerTransactions.description,
      direction: ledgerEntries.direction,
      amountMinor: ledgerEntries.amountMinor,
    })
    .from(ledgerEntries)
    .innerJoin(ledgerTransactions, eq(ledgerEntries.transactionId, ledgerTransactions.id))
    .innerJoin(ledgerAccounts, eq(ledgerEntries.accountId, ledgerAccounts.id))
    .where(eq(ledgerAccounts.code, providerPayableCode(providerId)))
    .orderBy(ledgerEntries.createdAt, ledgerEntries.id);

  const lines = [
    'date,transaction_id,reference_type,description,direction,amount_minor,amount_usd,running_balance_minor',
  ];

  let runningBalanceMinor = 0;
  for (const row of rows) {
    runningBalanceMinor += row.direction === 'credit' ? row.amountMinor : -row.amountMinor;
    lines.push(
      [
        DateTime.fromJSDate(row.createdAt, { zone: 'utc' }).toISO() ?? '',
        row.transactionId,
        row.referenceType,
        row.description,
        row.direction,
        row.amountMinor,
        formatMinorUsd(row.amountMinor),
        runningBalanceMinor,
      ]
        .map(csvCell)
        .join(','),
    );
  }

  return `${lines.join('\n')}\n`;
}

export interface DisburseProviderPayoutResult {
  payout: PayoutRecord;
  remainingBalanceMinor: number;
}

/**
 * Admin-initiated payout. The provider payable account is locked with
 * FOR UPDATE so concurrent disbursements cannot double-spend the balance.
 */
export async function disburseProviderPayout(
  adminUserId: string,
  input: DisbursePayoutInput,
  ipHash?: string,
  opts?: { paymentProvider?: PaymentProvider },
): Promise<DisburseProviderPayoutResult> {
  const parsed = disbursePayoutSchema.parse(input);
  const provider = opts?.paymentProvider ?? getPaymentProvider();

  return withTransaction(async (tx) => {
    const payableBalance = await getProviderPayableBalanceMinor(tx, parsed.providerId, true);
    if (payableBalance <= 0) {
      throw new AppError(
        422,
        'INSUFFICIENT_PAYABLE_BALANCE',
        'Provider has no positive withdrawable balance',
      );
    }

    const amountMinor = parsed.amountMinor ?? payableBalance;
    if (amountMinor > payableBalance) {
      throw new AppError(
        422,
        'INSUFFICIENT_PAYABLE_BALANCE',
        'Requested payout exceeds available balance',
      );
    }

    const [profile] = await tx
      .select({ stripeAccountId: providerProfiles.stripeAccountId })
      .from(providerProfiles)
      .where(eq(providerProfiles.userId, parsed.providerId))
      .limit(1);

    const [created] = await tx
      .insert(payouts)
      .values({
        providerId: parsed.providerId,
        amountMinor,
        currency: env.DEFAULT_CURRENCY,
        paymentProvider: provider.name,
        status: 'processing',
      })
      .returning();

    const transfer = await provider.transferToProvider({
      payoutId: created.id,
      providerId: parsed.providerId,
      amountMinor,
      currency: env.DEFAULT_CURRENCY,
      destinationAccountId: profile?.stripeAccountId ?? null,
      manualRef: parsed.manualRef,
      idempotencyKey: `payout:${created.id}`,
    });

    const txResult = await postProviderPayout(tx, {
      payoutId: created.id,
      providerId: parsed.providerId,
      amountMinor,
      currency: env.DEFAULT_CURRENCY,
    });

    const [updated] = await tx
      .update(payouts)
      .set({
        status: 'paid',
        externalTransferId: transfer.externalTransferId,
        ledgerTransactionId: txResult.transactionId,
        paidAt: new Date(),
      })
      .where(eq(payouts.id, created.id))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: 'payout.disbursed',
      targetType: 'payout',
      targetId: created.id,
      metadata: {
        providerId: parsed.providerId,
        amountMinor,
        externalTransferId: transfer.externalTransferId,
      },
      ipHash,
    });

    await createNotification(tx, {
      userId: parsed.providerId,
      type: 'payout.disbursed',
      title: 'Payout sent',
      body: `Your payout of ${formatMinorUsd(amountMinor)} has been sent.`,
      metadata: {
        payoutId: created.id,
        amountMinor,
        externalTransferId: transfer.externalTransferId,
      },
    });

    return { payout: updated, remainingBalanceMinor: payableBalance - amountMinor };
  });
}

export interface EligiblePayoutProvider {
  providerId: string;
  fullName: string;
  email: string;
  payableBalanceMinor: number;
  stripeAccountId: string | null;
}

export interface AdminPayoutsOverview {
  eligibleProviders: EligiblePayoutProvider[];
  payouts: PayoutRecord[];
}

/** Admin view of providers eligible for disbursement plus all payouts. */
export async function listAdminPayouts(): Promise<AdminPayoutsOverview> {
  const providerRows = await db
    .select({
      providerId: users.id,
      fullName: users.fullName,
      email: users.email,
      stripeAccountId: providerProfiles.stripeAccountId,
    })
    .from(users)
    .leftJoin(providerProfiles, eq(providerProfiles.userId, users.id))
    .where(and(eq(users.role, 'provider'), isNull(users.deletedAt)));

  const eligibleProviders: EligiblePayoutProvider[] = [];
  for (const row of providerRows) {
    const payableBalanceMinor = await getProviderPayableBalanceMinor(db, row.providerId);
    if (payableBalanceMinor > 0) {
      eligibleProviders.push({ ...row, payableBalanceMinor });
    }
  }

  const payoutRows = await db.select().from(payouts).orderBy(desc(payouts.createdAt));
  return { eligibleProviders, payouts: payoutRows };
}

/** CSV export of all providers with a positive payable balance. */
export async function exportAdminPayoutsBatchCsv(): Promise<string> {
  const { eligibleProviders } = await listAdminPayouts();
  const lines = [
    'provider_id,full_name,email,payable_balance_minor,payable_balance_usd,stripe_account_id',
    ...eligibleProviders.map((p) =>
      [
        p.providerId,
        p.fullName,
        p.email,
        p.payableBalanceMinor,
        formatMinorUsd(p.payableBalanceMinor),
        p.stripeAccountId,
      ]
        .map(csvCell)
        .join(','),
    ),
  ];
  return `${lines.join('\n')}\n`;
}
