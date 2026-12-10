import { eq, sql, inArray } from 'drizzle-orm';
import { LEDGER_SYSTEM_ACCOUNTS, calculatePlatformFeeMinor, LedgerAccountType, LedgerReferenceType } from '@handylink/shared';
import { db, Tx } from '../../db/index.js';
import { ledgerAccounts, ledgerTransactions, ledgerEntries } from '../../db/schema/ledger.js';
import { AppError } from '../../lib/errors.js';

const isSafePositiveInteger = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

export function providerPayableCode(providerId: string): string {
  return `provider_payable:${providerId}`;
}

export async function ensureAccount(
  tx: Tx | typeof db,
  input: { code: string; type: LedgerAccountType; currency?: string; ownerUserId?: string | null },
): Promise<{ id: string; code: string }> {
  const { code, type, currency = 'USD', ownerUserId = null } = input;

  await tx
    .insert(ledgerAccounts)
    .values({ code, type, currency, ownerUserId })
    .onConflictDoNothing({ target: ledgerAccounts.code });

  const row = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.code, code))
    .limit(1);

  if (row.length === 0) {
    throw new AppError(500, 'INTERNAL_ERROR', `Failed to ensure account ${code}`);
  }

  return row[0];
}

export interface PostLedgerTxInput {
  idempotencyKey: string;
  referenceType: LedgerReferenceType;
  referenceId: string;
  description: string;
  currency?: string;
  entries: Array<{
    accountCode: string;
    accountType: LedgerAccountType;
    ownerUserId?: string | null;
    direction: 'debit' | 'credit';
    amountMinor: number;
  }>;
}

export async function postTransaction(
  tx: Tx,
  input: PostLedgerTxInput,
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { idempotencyKey, referenceType, referenceId, description, currency = 'USD', entries } = input;

  if (entries.length < 2) {
    throw new AppError(400, 'UNBALANCED_LEDGER', 'At least two entries required');
  }

  let debitSum = 0;
  let creditSum = 0;
  for (const e of entries) {
    if (!isSafePositiveInteger(e.amountMinor)) {
      throw new AppError(400, 'UNBALANCED_LEDGER', 'All amounts must be positive safe integers');
    }
    if (e.direction === 'debit') {
      debitSum += e.amountMinor;
    } else {
      creditSum += e.amountMinor;
    }
  }

  if (debitSum !== creditSum) {
    throw new AppError(400, 'UNBALANCED_LEDGER', `Debits (${debitSum}) !== Credits (${creditSum})`);
  }

  // Ensure all accounts exist
  for (const e of entries) {
    await ensureAccount(tx, {
      code: e.accountCode,
      type: e.accountType,
      currency,
      ownerUserId: e.ownerUserId ?? null,
    });
  }

  // Check idempotency
  const existingTx = await tx
    .select({ id: ledgerTransactions.id })
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingTx.length > 0) {
    return { transactionId: existingTx[0].id, alreadyExisted: true };
  }

  // Insert transaction
  const [txRow] = await tx
    .insert(ledgerTransactions)
    .values({ idempotencyKey, referenceType, referenceId, description })
    .returning({ id: ledgerTransactions.id });

  const transactionId = txRow.id;

  // We need account IDs for the entries
  const accountCodes = [...new Set(entries.map((e) => e.accountCode))];
  const accounts = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(inArray(ledgerAccounts.code, accountCodes));

  const codeToId = new Map(accounts.map((a) => [a.code, a.id]));

  const entriesToInsert = entries.map((e) => ({
    transactionId,
    accountId: codeToId.get(e.accountCode)!,
    direction: e.direction,
    amountMinor: e.amountMinor,
  }));

  await tx.insert(ledgerEntries).values(entriesToInsert);

  return { transactionId, alreadyExisted: false };
}

async function postSimple(
  tx: Tx,
  key: string,
  refType: LedgerReferenceType,
  refId: string,
  description: string,
  debit: { accountCode: string; accountType: LedgerAccountType; amountMinor: number; ownerUserId?: string | null },
  credit: { accountCode: string; accountType: LedgerAccountType; amountMinor: number; ownerUserId?: string | null },
  currency = 'USD',
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  return postTransaction(tx, {
    idempotencyKey: key,
    referenceType: refType,
    referenceId: refId,
    description,
    currency,
    entries: [
      { ...debit, direction: 'debit' },
      { ...credit, direction: 'credit' },
    ],
  });
}

export async function postBookingCapture(
  tx: Tx,
  input: { bookingId: string; amountMinor: number; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { bookingId, amountMinor, currency = 'USD' } = input;
  return postSimple(
    tx,
    `capture:${bookingId}`,
    'booking_capture',
    bookingId,
    `Booking capture ${bookingId}`,
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.BOOKING_CASH_CLEARING, accountType: 'asset', amountMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', amountMinor },
    currency,
  );
}

export async function postPreReleaseFullRefund(
  tx: Tx,
  input: { bookingId: string; amountMinor: number; currency?: string; idempotencyKey?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { bookingId, amountMinor, currency = 'USD', idempotencyKey } = input;
  const key = idempotencyKey ?? `refund_pre_full:${bookingId}`;
  return postSimple(
    tx,
    key,
    'refund',
    bookingId,
    `Pre-release full refund ${bookingId}`,
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', amountMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.REFUNDS_PAID, accountType: 'asset', amountMinor },
    currency,
  );
}

export async function postPreReleasePartialRefundAndRelease(
  tx: Tx,
  input: {
    bookingId: string;
    providerId: string;
    totalMinor: number;
    refundMinor: number;
    feeBps: number;
    currency?: string;
    idempotencyKey?: string;
  },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { bookingId, providerId, totalMinor, refundMinor, feeBps, currency = 'USD', idempotencyKey } = input;

  if (!(refundMinor > 0 && refundMinor < totalMinor)) {
    throw new AppError(400, 'UNBALANCED_LEDGER', 'refundMinor must be > 0 and < totalMinor');
  }

  const nonRefunded = totalMinor - refundMinor;
  const fee = calculatePlatformFeeMinor(nonRefunded, feeBps);
  const providerNet = nonRefunded - fee;
  const key = idempotencyKey ?? `refund_pre_partial:${bookingId}`;

  const entries: PostLedgerTxInput['entries'] = [
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', direction: 'debit', amountMinor: totalMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.REFUNDS_PAID, accountType: 'asset', direction: 'credit', amountMinor: refundMinor },
  ];

  if (fee > 0) {
    entries.push({ accountCode: LEDGER_SYSTEM_ACCOUNTS.PLATFORM_FEE_REVENUE, accountType: 'revenue', direction: 'credit', amountMinor: fee });
  }
  if (providerNet > 0) {
    entries.push({
      accountCode: providerPayableCode(providerId),
      accountType: 'liability',
      ownerUserId: providerId,
      direction: 'credit',
      amountMinor: providerNet,
    });
  }

  return postTransaction(tx, {
    idempotencyKey: key,
    referenceType: 'refund',
    referenceId: bookingId,
    description: `Pre-release partial refund + release ${bookingId}`,
    currency,
    entries,
  });
}

export async function postEscrowRelease(
  tx: Tx,
  input: { bookingId: string; providerId: string; amountMinor: number; feeBps: number; currency?: string; idempotencyKey?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { bookingId, providerId, amountMinor, feeBps, currency = 'USD', idempotencyKey } = input;

  const fee = calculatePlatformFeeMinor(amountMinor, feeBps);
  const providerNet = amountMinor - fee;
  const key = idempotencyKey ?? `release:${bookingId}`;

  const entries: PostLedgerTxInput['entries'] = [
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', direction: 'debit', amountMinor },
  ];

  if (fee > 0) {
    entries.push({ accountCode: LEDGER_SYSTEM_ACCOUNTS.PLATFORM_FEE_REVENUE, accountType: 'revenue', direction: 'credit', amountMinor: fee });
  }
  if (providerNet > 0) {
    entries.push({
      accountCode: providerPayableCode(providerId),
      accountType: 'liability',
      ownerUserId: providerId,
      direction: 'credit',
      amountMinor: providerNet,
    });
  }

  return postTransaction(tx, {
    idempotencyKey: key,
    referenceType: 'escrow_release',
    referenceId: bookingId,
    description: `Escrow release ${bookingId}`,
    currency,
    entries,
  });
}

export async function postProviderPayout(
  tx: Tx,
  input: { payoutId: string; providerId: string; amountMinor: number; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { payoutId, providerId, amountMinor, currency = 'USD' } = input;
  return postSimple(
    tx,
    `payout:${payoutId}`,
    'payout',
    payoutId,
    `Provider payout ${payoutId}`,
    { accountCode: providerPayableCode(providerId), accountType: 'liability', ownerUserId: providerId, amountMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.PAYOUTS_DISBURSED, accountType: 'asset', amountMinor },
    currency,
  );
}

export async function postPostReleaseDisputeRefund(
  tx: Tx,
  input: { disputeId: string; providerId: string; refundMinor: number; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { disputeId, providerId, refundMinor, currency = 'USD' } = input;
  return postSimple(
    tx,
    `dispute_post_refund:${disputeId}`,
    'dispute_resolution',
    disputeId,
    `Post-release dispute refund ${disputeId}`,
    { accountCode: providerPayableCode(providerId), accountType: 'liability', ownerUserId: providerId, amountMinor: refundMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.REFUNDS_PAID, accountType: 'asset', amountMinor: refundMinor },
    currency,
  );
}

export async function postTransferReversalRecovery(
  tx: Tx,
  input: { disputeId: string; providerId: string; reversedMinor: number; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { disputeId, providerId, reversedMinor, currency = 'USD' } = input;
  return postSimple(
    tx,
    `transfer_reversal:${disputeId}`,
    'transfer_reversal',
    disputeId,
    `Stripe transfer reversal recovery ${disputeId}`,
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.PAYOUTS_DISBURSED, accountType: 'asset', amountMinor: reversedMinor },
    { accountCode: providerPayableCode(providerId), accountType: 'liability', ownerUserId: providerId, amountMinor: reversedMinor },
    currency,
  );
}

export async function postDisputeWriteoff(
  tx: Tx,
  input: { disputeId: string; providerId: string; amountMinor: number; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { disputeId, providerId, amountMinor, currency = 'USD' } = input;
  return postSimple(
    tx,
    `dispute_writeoff:${disputeId}`,
    'dispute_writeoff',
    disputeId,
    `Admin dispute write-off ${disputeId}`,
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.PLATFORM_DISPUTE_LOSS, accountType: 'expense', amountMinor },
    { accountCode: providerPayableCode(providerId), accountType: 'liability', ownerUserId: providerId, amountMinor: amountMinor },
    currency,
  );
}

export async function postOrphanedPaymentAutoRefund(
  tx: Tx,
  input: { bookingId: string; amountMinor: number; currency?: string },
): Promise<{ captureTxId: string; refundTxId: string }> {
  const { bookingId, amountMinor, currency = 'USD' } = input;

  const captureResult = await postTransaction(tx, {
    idempotencyKey: `orphan_capture:${bookingId}`,
    referenceType: 'booking_capture',
    referenceId: bookingId,
    description: `Orphaned payment capture ${bookingId}`,
    currency,
    entries: [
      { accountCode: LEDGER_SYSTEM_ACCOUNTS.BOOKING_CASH_CLEARING, accountType: 'asset', direction: 'debit', amountMinor },
      { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', direction: 'credit', amountMinor },
    ],
  });

  const refundResult = await postTransaction(tx, {
    idempotencyKey: `orphan_refund:${bookingId}`,
    referenceType: 'refund',
    referenceId: bookingId,
    description: `Orphaned payment auto-refund ${bookingId}`,
    currency,
    entries: [
      { accountCode: LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, accountType: 'liability', direction: 'debit', amountMinor },
      { accountCode: LEDGER_SYSTEM_ACCOUNTS.REFUNDS_PAID, accountType: 'asset', direction: 'credit', amountMinor },
    ],
  });

  return { captureTxId: captureResult.transactionId, refundTxId: refundResult.transactionId };
}

export async function postSubscriptionPayment(
  tx: Tx,
  input: { subscriptionId: string; amountMinor: number; periodKey: string; currency?: string },
): Promise<{ transactionId: string; alreadyExisted: boolean }> {
  const { subscriptionId, amountMinor, periodKey, currency = 'USD' } = input;
  return postSimple(
    tx,
    `subscription:${subscriptionId}:${periodKey}`,
    'subscription',
    subscriptionId,
    `Subscription payment ${subscriptionId} ${periodKey}`,
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.SUBSCRIPTION_CASH_CLEARING, accountType: 'asset', amountMinor },
    { accountCode: LEDGER_SYSTEM_ACCOUNTS.PLATFORM_SUBSCRIPTION_REVENUE, accountType: 'revenue', amountMinor },
    currency,
  );
}

export async function getProviderPayableBalanceMinor(
  executor: Tx | typeof db,
  providerId: string,
  lockForUpdate = false,
): Promise<number> {
  const code = providerPayableCode(providerId);

  // Ensure account exists
  await ensureAccount(executor, { code, type: 'liability', ownerUserId: providerId });

  if (lockForUpdate) {
    await executor.execute(sql`SELECT id FROM ledger_accounts WHERE code = ${code} FOR UPDATE`);
  }

  const result = await executor.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN le.direction = 'credit' THEN le.amount_minor ELSE -le.amount_minor END
    ), 0)::text AS balance
    FROM ledger_entries le
    JOIN ledger_accounts la ON la.id = le.account_id
    WHERE la.code = ${code}
  `);

  const balanceStr = result.rows[0]?.balance ?? '0';
  return Number(balanceStr);
}

export interface GlobalLedgerBalanceReport {
  bookingCashInflowMinor: number;
  escrowHeldMinor: number;
  providerPayableTotalMinor: number;
  payoutsDisbursedMinor: number;
  platformFeeRevenueMinor: number;
  refundsPaidMinor: number;
  disputeLossMinor: number;
  deltaMinor: number;
  subscriptionCashInflowMinor: number;
  subscriptionRevenueMinor: number;
  subscriptionDeltaMinor: number;
  isBalanced: boolean;
}

async function getAccountNetMinor(
  executor: Tx | typeof db,
  accountCode: string,
  debitMinusCredit: boolean,
): Promise<number> {
  const result = await executor.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN le.direction = 'debit' THEN le.amount_minor ELSE -le.amount_minor END
    ), 0)::text AS net
    FROM ledger_entries le
    JOIN ledger_accounts la ON la.id = le.account_id
    WHERE la.code = ${accountCode}
  `);
  const net = Number(result.rows[0]?.net ?? '0');
  const value = debitMinusCredit ? net : -net;
  // Normalize -0 to 0
  return value === 0 ? 0 : value;
}

async function getProviderPayableTotalMinor(executor: Tx | typeof db): Promise<number> {
  const result = await executor.execute(sql`
    SELECT COALESCE(SUM(
      CASE WHEN le.direction = 'credit' THEN le.amount_minor ELSE -le.amount_minor END
    ), 0)::text AS total
    FROM ledger_entries le
    JOIN ledger_accounts la ON la.id = le.account_id
    WHERE la.code LIKE 'provider_payable:%'
  `);
  return Number(result.rows[0]?.total ?? '0');
}

export async function verifyGlobalLedgerBalance(
  executor: Tx | typeof db = db,
): Promise<GlobalLedgerBalanceReport> {
  const bookingCashInflowMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.BOOKING_CASH_CLEARING, true);
  const escrowHeldMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.ESCROW_HELD_LIABILITY, false);
  const providerPayableTotalMinor = await getProviderPayableTotalMinor(executor);
  const payoutsDisbursedMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.PAYOUTS_DISBURSED, false);
  const platformFeeRevenueMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.PLATFORM_FEE_REVENUE, false);
  const refundsPaidMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.REFUNDS_PAID, false);
  const disputeLossMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.PLATFORM_DISPUTE_LOSS, true);

  const deltaMinor =
    bookingCashInflowMinor -
    (escrowHeldMinor + providerPayableTotalMinor + payoutsDisbursedMinor + platformFeeRevenueMinor + refundsPaidMinor - disputeLossMinor);

  const subscriptionCashInflowMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.SUBSCRIPTION_CASH_CLEARING, true);
  const subscriptionRevenueMinor = await getAccountNetMinor(executor, LEDGER_SYSTEM_ACCOUNTS.PLATFORM_SUBSCRIPTION_REVENUE, false);
  const subscriptionDeltaMinor = subscriptionCashInflowMinor - subscriptionRevenueMinor;

  return {
    bookingCashInflowMinor,
    escrowHeldMinor,
    providerPayableTotalMinor,
    payoutsDisbursedMinor,
    platformFeeRevenueMinor,
    refundsPaidMinor,
    disputeLossMinor,
    deltaMinor,
    subscriptionCashInflowMinor,
    subscriptionRevenueMinor,
    subscriptionDeltaMinor,
    isBalanced: deltaMinor === 0 && subscriptionDeltaMinor === 0,
  };
}

export async function listRecentLedgerTransactions(
  executor: Tx | typeof db = db,
  limit = 100,
): Promise<
  Array<{
    id: string;
    idempotencyKey: string;
    referenceType: LedgerReferenceType;
    referenceId: string;
    description: string;
    createdAt: Date;
    entries: Array<{
      accountCode: string;
      direction: 'debit' | 'credit';
      amountMinor: number;
    }>;
  }>
> {
  const txs = await executor
    .select({
      id: ledgerTransactions.id,
      idempotencyKey: ledgerTransactions.idempotencyKey,
      referenceType: ledgerTransactions.referenceType,
      referenceId: ledgerTransactions.referenceId,
      description: ledgerTransactions.description,
      createdAt: ledgerTransactions.createdAt,
    })
    .from(ledgerTransactions)
    .orderBy(ledgerTransactions.createdAt)
    .limit(limit);

  const txIds = txs.map((t) => t.id);
  if (txIds.length === 0) return [];

  const entries = await executor
    .select({
      transactionId: ledgerEntries.transactionId,
      accountCode: ledgerAccounts.code,
      direction: ledgerEntries.direction,
      amountMinor: ledgerEntries.amountMinor,
    })
    .from(ledgerEntries)
    .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId))
    .where(inArray(ledgerEntries.transactionId, txIds))
    .orderBy(ledgerEntries.createdAt);

  const entriesByTx = new Map<string, typeof entries>();
  for (const e of entries) {
    const arr = entriesByTx.get(e.transactionId) ?? [];
    arr.push(e);
    entriesByTx.set(e.transactionId, arr);
  }

  return txs.map((t) => ({
    id: t.id,
    idempotencyKey: t.idempotencyKey,
    referenceType: t.referenceType as LedgerReferenceType,
    referenceId: t.referenceId,
    description: t.description,
    createdAt: t.createdAt,
    entries: (entriesByTx.get(t.id) ?? []).map((e) => ({
      accountCode: e.accountCode,
      direction: e.direction as 'debit' | 'credit',
      amountMinor: e.amountMinor,
    })),
  }));
}