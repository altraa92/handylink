import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestResources, configureTestEnv, getTestPool, resetDatabase } from './setup.js';

configureTestEnv();

async function createProviderUser(email: string): Promise<string> {
  const pool = getTestPool();
  const res = await pool.query<{ id: string }>(
    `INSERT INTO users (email, role, full_name, timezone, is_adult_confirmed)
     VALUES ($1, 'provider', 'Test Provider', 'UTC', true) RETURNING id`,
    [email],
  );
  return res.rows[0].id;
}

describe('T4 — Double-Entry Ledger Engine & Global Accounting Equation Invariant', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestResources();
  });

  it('maintains Delta = $0.00 across capture, release, partial/full pre-release refunds, payouts, post-release disputes, reversals, write-offs, orphans & subscriptions', async () => {
    const { db, withTransaction } = await import('../src/db/index.js');
    const ledger = await import('../src/modules/ledger/ledger.service.js');

    const provider1 = await createProviderUser('p1@example.com');
    const provider2 = await createProviderUser('p2@example.com');

    const assertBalanced = async () => {
      const report = await ledger.verifyGlobalLedgerBalance(db);
      expect(report.deltaMinor).toBe(0);
      expect(report.subscriptionDeltaMinor).toBe(0);
      expect(report.isBalanced).toBe(true);
      return report;
    };

    // 1. Booking A: $100 capture -> standard release (10% Free fee) -> full $90 payout
    const bookingA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const payoutA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    await withTransaction(async (tx) => {
      const r1 = await ledger.postBookingCapture(tx, { bookingId: bookingA, amountMinor: 10000 });
      expect(r1.alreadyExisted).toBe(false);
      // Idempotent duplicate call must not double-post
      const r2 = await ledger.postBookingCapture(tx, { bookingId: bookingA, amountMinor: 10000 });
      expect(r2.alreadyExisted).toBe(true);
      expect(r2.transactionId).toBe(r1.transactionId);
    });
    let rep = await assertBalanced();
    expect(rep.bookingCashInflowMinor).toBe(10000);
    expect(rep.escrowHeldMinor).toBe(10000);
    expect(rep.platformFeeRevenueMinor).toBe(0);

    await withTransaction(async (tx) => {
      await ledger.postEscrowRelease(tx, {
        bookingId: bookingA,
        providerId: provider1,
        amountMinor: 10000,
        feeBps: 1000,
      });
    });
    rep = await assertBalanced();
    expect(rep.escrowHeldMinor).toBe(0);
    expect(rep.platformFeeRevenueMinor).toBe(1000);
    expect(rep.providerPayableTotalMinor).toBe(9000);
    expect(await ledger.getProviderPayableBalanceMinor(db, provider1)).toBe(9000);

    await withTransaction(async (tx) => {
      await ledger.postProviderPayout(tx, {
        payoutId: payoutA,
        providerId: provider1,
        amountMinor: 9000,
      });
    });
    rep = await assertBalanced();
    expect(rep.payoutsDisbursedMinor).toBe(9000);
    expect(await ledger.getProviderPayableBalanceMinor(db, provider1)).toBe(0);

    // 2. Post-release dispute on Booking A: $50 refund to customer -> platform fee ($10) UNTOUCHED, provider1 payable = -$50
    const disputeA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await withTransaction(async (tx) => {
      await ledger.postPostReleaseDisputeRefund(tx, {
        disputeId: disputeA,
        providerId: provider1,
        refundMinor: 5000,
      });
    });
    rep = await assertBalanced();
    expect(rep.platformFeeRevenueMinor).toBe(1000); // irrevocable!
    expect(rep.refundsPaidMinor).toBe(5000);
    expect(await ledger.getProviderPayableBalanceMinor(db, provider1)).toBe(-5000);

    // 2b. Partial Stripe Transfer Reversal recovers $20 -> payoutsDisbursed drops $90 -> $70, provider1 payable becomes -$30
    await withTransaction(async (tx) => {
      await ledger.postTransferReversalRecovery(tx, {
        disputeId: disputeA,
        providerId: provider1,
        reversedMinor: 2000,
      });
    });
    rep = await assertBalanced();
    expect(rep.payoutsDisbursedMinor).toBe(7000);
    expect(await ledger.getProviderPayableBalanceMinor(db, provider1)).toBe(-3000);

    // 2c. Future Booking B ($100, 10% fee) releases $90 to provider1 -> auto-offsets -$30 to +$60!
    const bookingB = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await withTransaction(async (tx) => {
      await ledger.postBookingCapture(tx, { bookingId: bookingB, amountMinor: 10000 });
      await ledger.postEscrowRelease(tx, {
        bookingId: bookingB,
        providerId: provider1,
        amountMinor: 10000,
        feeBps: 1000,
      });
    });
    rep = await assertBalanced();
    expect(await ledger.getProviderPayableBalanceMinor(db, provider1)).toBe(6000);

    // 3. Booking C: Pre-release partial refund ($40) + release ($60 @ 10% = $6 fee, $54 provider2) -> 0% fee on refunded $40
    const bookingC = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    await withTransaction(async (tx) => {
      await ledger.postBookingCapture(tx, { bookingId: bookingC, amountMinor: 10000 });
      await ledger.postPreReleasePartialRefundAndRelease(tx, {
        bookingId: bookingC,
        providerId: provider2,
        totalMinor: 10000,
        refundMinor: 4000,
        feeBps: 1000,
      });
    });
    rep = await assertBalanced();
    expect(await ledger.getProviderPayableBalanceMinor(db, provider2)).toBe(5400);
    expect(rep.platformFeeRevenueMinor).toBe(1000 + 1000 + 600); // $26.00 total fees

    // 4. Booking D: Pre-release full refund ($80) -> $0 platform fee
    const bookingD = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    await withTransaction(async (tx) => {
      await ledger.postBookingCapture(tx, { bookingId: bookingD, amountMinor: 8000 });
      await ledger.postPreReleaseFullRefund(tx, { bookingId: bookingD, amountMinor: 8000 });
    });
    rep = await assertBalanced();
    expect(rep.platformFeeRevenueMinor).toBe(2600); // unchanged

    // 5. Booking E: Orphaned late payment auto-refund ($75)
    const bookingE = '11111111-2222-4333-8444-555555555555';
    await withTransaction(async (tx) => {
      await ledger.postOrphanedPaymentAutoRefund(tx, { bookingId: bookingE, amountMinor: 7500 });
    });
    rep = await assertBalanced();

    // 6. Dispute write-off on provider2 after a post-release deficit
    const disputeB = '22222222-3333-4444-8555-666666666666';
    await withTransaction(async (tx) => {
      await ledger.postPostReleaseDisputeRefund(tx, {
        disputeId: disputeB,
        providerId: provider2,
        refundMinor: 6000, // drives provider2 from +5400 -> -600
      });
      await ledger.postDisputeWriteoff(tx, {
        disputeId: disputeB,
        providerId: provider2,
        amountMinor: 600, // writes off -600 deficit -> 0
      });
    });
    rep = await assertBalanced();
    expect(await ledger.getProviderPayableBalanceMinor(db, provider2)).toBe(0);
    expect(rep.disputeLossMinor).toBe(600);

    // 7. Pro subscription payment ($29) is isolated in subscription cash/revenue so Booking Flow stays Delta = 0
    const subId = '33333333-4444-4555-8666-777777777777';
    await withTransaction(async (tx) => {
      await ledger.postSubscriptionPayment(tx, {
        subscriptionId: subId,
        amountMinor: 2900,
        periodKey: '2026-06',
      });
    });
    rep = await assertBalanced();
    expect(rep.subscriptionCashInflowMinor).toBe(2900);
    expect(rep.subscriptionRevenueMinor).toBe(2900);
    expect(rep.deltaMinor).toBe(0);
  });

  it('rejects unbalanced postings and non-positive amounts before DB commit', async () => {
    const { withTransaction } = await import('../src/db/index.js');
    const ledger = await import('../src/modules/ledger/ledger.service.js');

    await expect(
      withTransaction(async (tx) => {
        await ledger.postTransaction(tx, {
          idempotencyKey: 'bad-unbalanced',
          referenceType: 'booking_capture',
          referenceId: '11111111-1111-4111-8111-111111111111',
          description: 'Unbalanced',
          entries: [
            {
              accountCode: 'booking_cash_clearing',
              accountType: 'asset',
              direction: 'debit',
              amountMinor: 1000,
            },
            {
              accountCode: 'escrow_held_liability',
              accountType: 'liability',
              direction: 'credit',
              amountMinor: 900,
            },
          ],
        });
      }),
    ).rejects.toThrow();

    await expect(
      withTransaction(async (tx) => {
        await ledger.postTransaction(tx, {
          idempotencyKey: 'bad-single-leg',
          referenceType: 'booking_capture',
          referenceId: '11111111-1111-4111-8111-111111111111',
          description: 'Single leg',
          entries: [
            {
              accountCode: 'booking_cash_clearing',
              accountType: 'asset',
              direction: 'debit',
              amountMinor: 1000,
            },
          ],
        });
      }),
    ).rejects.toThrow();
  });
});
