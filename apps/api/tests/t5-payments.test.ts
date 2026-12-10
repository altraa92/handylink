import { describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import { configureTestEnv } from './setup.js';

configureTestEnv();

describe('T5 — Payment Adapter Port, StripeAdapter, ManualTransferAdapter & Factory', () => {
  it('switches cleanly between stripe and manual via factory without controller branching', async () => {
    const { getPaymentProvider } = await import('../src/modules/payments/factory.js');

    process.env.PAYMENT_PROVIDER = 'manual';
    const manual = getPaymentProvider();
    expect(manual.name).toBe('manual');

    process.env.PAYMENT_PROVIDER = 'stripe';
    const stripe = getPaymentProvider();
    expect(stripe.name).toBe('stripe');

    expect(getPaymentProvider('manual').name).toBe('manual');
    expect(getPaymentProvider('stripe').name).toBe('stripe');
    process.env.PAYMENT_PROVIDER = 'manual';
  });

  it('ManualTransferProvider handles checkout, payout ref enforcement, proration, downgrade, and HMAC webhook verification', async () => {
    const { ManualTransferProvider, signManualWebhookPayload } = await import(
      '../src/modules/payments/manual.adapter.js'
    );

    const secret = 'manual_whsec_unit_test_secret_32chars';
    const adapter = new ManualTransferProvider({
      bankName: 'HandyLink Bank',
      accountName: 'HandyLink Escrow',
      accountNumber: '0012345678',
      routingNumber: '021000021',
      webhookSecret: secret,
    });

    const checkout = await adapter.createBookingCheckout({
      bookingId: '11111111-1111-4111-8111-111111111111',
      bookingCode: 'HL-ABC123',
      serviceTitle: 'Deep Clean',
      amountMinor: 12000,
      currency: 'USD',
      customerEmail: 'cust@example.com',
      successUrl: 'http://localhost:5173/ok',
      cancelUrl: 'http://localhost:5173/cancel',
    });
    expect(checkout.mode).toBe('manual_transfer');
    if (checkout.mode === 'manual_transfer') {
      expect(checkout.bankInstructions.reference).toBe('HL-ABC123');
      expect(checkout.bankInstructions.amountMinor).toBe(12000);
    }

    // Payout requires manualRef
    await expect(
      adapter.transferToProvider({
        payoutId: '22222222-2222-4222-8222-222222222222',
        providerId: '33333333-3333-4333-8333-333333333333',
        amountMinor: 9000,
        currency: 'USD',
        idempotencyKey: 'payout-1',
      }),
    ).rejects.toThrow();

    const paid = await adapter.transferToProvider({
      payoutId: '22222222-2222-4222-8222-222222222222',
      providerId: '33333333-3333-4333-8333-333333333333',
      amountMinor: 9000,
      currency: 'USD',
      manualRef: 'ACH-2026-999',
      idempotencyKey: 'payout-1',
    });
    expect(paid).toEqual({ externalTransferId: 'ACH-2026-999', status: 'paid' });

    // Reversal returns graceful failure so caller leaves negative ledger balance
    const rev = await adapter.reverseProviderTransfer({
      externalTransferId: 'ACH-2026-999',
      amountMinor: 4000,
      idempotencyKey: 'rev-1',
    });
    expect(rev.succeeded).toBe(false);
    expect(rev.reversedAmountMinor).toBe(0);

    // Subscription proration
    const sub = await adapter.upgradeSubscription({
      providerId: '33333333-3333-4333-8333-333333333333',
      email: 'prov@example.com',
      planPriceMinor: 2900,
      remainingSeconds: 15 * 86400,
      periodSeconds: 30 * 86400,
      idempotencyKey: 'sub-up-1',
    });
    expect(sub.status).toBe('active');
    expect(sub.proratedAmountMinor).toBe(1450);

    // Manual HMAC webhook verification
    const raw = Buffer.from(
      JSON.stringify({
        id: 'man_evt_001',
        type: 'payment.succeeded',
        bookingId: '11111111-1111-4111-8111-111111111111',
        externalPaymentId: 'MAN-HL-ABC123',
      }),
    );
    const sig = signManualWebhookPayload(raw, secret);
    const verified = adapter.verifyWebhookSignature(raw, { 'x-handylink-signature': sig });
    expect(verified.provider).toBe('manual');
    expect(verified.externalEventId).toBe('man_evt_001');
    expect(verified.eventType).toBe('payment.succeeded');
    expect(verified.bookingId).toBe('11111111-1111-4111-8111-111111111111');

    // Invalid signature rejected
    expect(() =>
      adapter.verifyWebhookSignature(raw, { 'x-handylink-signature': 'sha256=deadbeef' }),
    ).toThrow();
    expect(() => adapter.verifyWebhookSignature(raw, {})).toThrow();
  });

  it('StripePaymentProvider verifies real Stripe HMAC signatures, enforces 30m checkout minimum, and handles transfer reversal failure gracefully', async () => {
    const { StripePaymentProvider } = await import('../src/modules/payments/stripe.adapter.js');

    const webhookSecret = 'whsec_test_real_hmac_secret_123456';
    const realStripeForSigning = new Stripe('sk_test_dummy_1234567890');

    const createSession = vi.fn().mockResolvedValue({
      id: 'cs_test_123',
      url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      expires_at: Math.floor(Date.now() / 1000) + 1800,
    });
    const expireSession = vi.fn().mockResolvedValue({ id: 'cs_test_123', status: 'expired' });
    const createRefund = vi.fn().mockResolvedValue({ id: 're_test_123', status: 'succeeded' });
    const createTransfer = vi.fn().mockResolvedValue({ id: 'tr_test_123' });
    const createReversal = vi
      .fn()
      .mockRejectedValueOnce(new Error('Insufficient funds in connected account'))
      .mockResolvedValueOnce({ id: 'trr_test_123', amount: 5000 });

    const mockStripeClient = {
      checkout: { sessions: { create: createSession, expire: expireSession } },
      refunds: { create: createRefund },
      transfers: { create: createTransfer, createReversal },
      webhooks: realStripeForSigning.webhooks,
    };

    const adapter = new StripePaymentProvider({
      stripeClient: mockStripeClient as unknown as Stripe,
      webhookSecret,
      proPriceId: 'price_test_pro',
    });

    const beforeSec = Math.floor(Date.now() / 1000);
    const checkout = await adapter.createBookingCheckout({
      bookingId: '11111111-1111-4111-8111-111111111111',
      bookingCode: 'HL-STR01',
      serviceTitle: 'Plumbing Fix',
      amountMinor: 15000,
      currency: 'USD',
      customerEmail: 'cust@example.com',
      successUrl: 'http://localhost:5173/ok',
      cancelUrl: 'http://localhost:5173/cancel',
    });
    expect(checkout.mode).toBe('redirect');
    expect(createSession).toHaveBeenCalledTimes(1);
    const sessionArgs = createSession.mock.calls[0][0] as { expires_at: number };
    expect(sessionArgs.expires_at).toBeGreaterThanOrEqual(beforeSec + 1800);

    await adapter.expireCheckoutSession('cs_test_123');
    expect(expireSession).toHaveBeenCalledWith('cs_test_123');

    const refund = await adapter.refundPayment({
      bookingId: '11111111-1111-4111-8111-111111111111',
      externalPaymentId: 'pi_test_123',
      amountMinor: 15000,
      reason: 'canceled',
      idempotencyKey: 'ref-1',
    });
    expect(refund).toEqual({ externalRefundId: 're_test_123', status: 'succeeded' });

    const transfer = await adapter.transferToProvider({
      payoutId: '22222222-2222-4222-8222-222222222222',
      providerId: '33333333-3333-4333-8333-333333333333',
      amountMinor: 13500,
      currency: 'USD',
      destinationAccountId: 'acct_test_123',
      idempotencyKey: 'tr-1',
    });
    expect(transfer).toEqual({ externalTransferId: 'tr_test_123', status: 'paid' });

    // Reversal failure returns succeeded: false without throwing
    const revFail = await adapter.reverseProviderTransfer({
      externalTransferId: 'tr_test_123',
      amountMinor: 5000,
      idempotencyKey: 'rev-fail',
    });
    expect(revFail.succeeded).toBe(false);
    expect(revFail.reversedAmountMinor).toBe(0);

    // Reversal success returns reversedAmountMinor
    const revOk = await adapter.reverseProviderTransfer({
      externalTransferId: 'tr_test_123',
      amountMinor: 5000,
      idempotencyKey: 'rev-ok',
    });
    expect(revOk).toEqual({
      succeeded: true,
      reversedAmountMinor: 5000,
      externalReversalId: 'trr_test_123',
    });

    // Real Stripe HMAC webhook signature verification
    const payloadStr = JSON.stringify({
      id: 'evt_test_999',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_123',
          payment_intent: 'pi_test_123',
          metadata: { bookingId: '11111111-1111-4111-8111-111111111111' },
        },
      },
    });
    const sigHeader = realStripeForSigning.webhooks.generateTestHeaderString({
      payload: payloadStr,
      secret: webhookSecret,
    });
    const verified = adapter.verifyWebhookSignature(Buffer.from(payloadStr), {
      'stripe-signature': sigHeader,
    });
    expect(verified.provider).toBe('stripe');
    expect(verified.externalEventId).toBe('evt_test_999');
    expect(verified.eventType).toBe('payment.succeeded');
    expect(verified.bookingId).toBe('11111111-1111-4111-8111-111111111111');

    // Tampered payload fails HMAC check
    expect(() =>
      adapter.verifyWebhookSignature(Buffer.from(payloadStr + ' '), {
        'stripe-signature': sigHeader,
      }),
    ).toThrow();
  });
});
