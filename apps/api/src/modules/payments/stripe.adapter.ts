import Stripe from 'stripe';
import { calculateProrationMinor } from '@handylink/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type {
  CheckoutResult,
  ConnectOnboardInput,
  ConnectOnboardingResult,
  DowngradeSubInput,
  IdentitySessionInput,
  IdentitySessionResult,
  NormalizedWebhookEventType,
  PaymentProvider,
  RefundInput,
  RefundResult,
  ReverseTransferInput,
  ReverseTransferResult,
  SubResult,
  TransferInput,
  TransferResult,
  UpgradeSubInput,
  VerifiedWebhookEvent,
  WebhookHeaderMap,
  CreateCheckoutInput,
} from './provider.interface.js';

export interface StripeAdapterConfig {
  /** Defaults to env.STRIPE_SECRET_KEY. Ignored when stripeClient is injected. */
  secretKey?: string;
  /** Defaults to env.STRIPE_WEBHOOK_SECRET. */
  webhookSecret?: string;
  /** Defaults to env.STRIPE_PRO_PRICE_ID. */
  proPriceId?: string;
  /** Injectable client (e.g. a mock in tests) — no live Stripe HTTP calls. */
  stripeClient?: Stripe;
}

const CHECKOUT_EXPIRY_SECONDS = 30 * 60;

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Accepts either a plain id or an expanded Stripe object with an `id`. */
function readId(value: unknown): string | undefined {
  return readString(value) ?? readString(asRecord(value).id);
}

function readHeader(headers: WebhookHeaderMap, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted) continue;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value[0];
  }
  return undefined;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function normalizeStripeEventType(rawType: string): NormalizedWebhookEventType {
  switch (rawType) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'payment_intent.succeeded':
    case 'charge.succeeded':
      return 'payment.succeeded';
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
    case 'payment_intent.payment_failed':
    case 'charge.failed':
    case 'charge.expired':
      return 'payment.failed';
    case 'identity.verification_session.verified':
      return 'kyc.verified';
    case 'identity.verification_session.requires_input':
      return 'kyc.requires_input';
    case 'invoice.paid':
    case 'invoice.payment_succeeded':
      return 'subscription.renewed';
    case 'invoice.payment_failed':
      return 'subscription.renewal_failed';
    case 'customer.subscription.deleted':
      return 'subscription.canceled';
    default:
      return 'unknown';
  }
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  private readonly stripe: Stripe;
  private readonly webhookSecret: string;
  private readonly proPriceId?: string;

  constructor(config: StripeAdapterConfig = {}) {
    if (config.stripeClient) {
      this.stripe = config.stripeClient;
    } else {
      const secretKey = config.secretKey ?? env.STRIPE_SECRET_KEY;
      if (!secretKey) {
        throw new AppError(500, 'INTERNAL_ERROR', 'STRIPE_SECRET_KEY is required');
      }
      this.stripe = new Stripe(secretKey);
    }
    this.webhookSecret = config.webhookSecret ?? env.STRIPE_WEBHOOK_SECRET ?? '';
    this.proPriceId = config.proPriceId ?? env.STRIPE_PRO_PRICE_ID;
  }

  async createBookingCheckout(input: CreateCheckoutInput): Promise<CheckoutResult> {
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + CHECKOUT_EXPIRY_SECONDS;
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: input.customerEmail,
      line_items: [
        {
          price_data: {
            currency: input.currency.toLowerCase(),
            unit_amount: input.amountMinor,
            product_data: { name: input.serviceTitle },
          },
          quantity: 1,
        },
      ],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      expires_at: expiresAtSeconds,
      metadata: { bookingId: input.bookingId, bookingCode: input.bookingCode },
    });

    return {
      mode: 'redirect',
      externalPaymentId: session.id,
      checkoutUrl: session.url ?? input.successUrl,
      expiresAt: new Date(expiresAtSeconds * 1000),
    };
  }

  async expireCheckoutSession(externalPaymentId: string): Promise<void> {
    try {
      await this.stripe.checkout.sessions.expire(externalPaymentId);
    } catch {
      // Already expired or completed — nothing to do.
    }
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    const refund = await this.stripe.refunds.create(
      {
        payment_intent: input.externalPaymentId,
        amount: input.amountMinor,
        reason: 'requested_by_customer',
        metadata: { bookingId: input.bookingId, reason: input.reason },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return {
      externalRefundId: refund.id,
      status: refund.status === 'succeeded' ? 'succeeded' : 'pending',
    };
  }

  async transferToProvider(input: TransferInput): Promise<TransferResult> {
    if (!input.destinationAccountId) {
      throw new AppError(
        400,
        'STRIPE_CONNECT_REQUIRED',
        'A connected Stripe account is required for provider payouts',
      );
    }
    const transfer = await this.stripe.transfers.create(
      {
        amount: input.amountMinor,
        currency: input.currency.toLowerCase(),
        destination: input.destinationAccountId,
        metadata: { payoutId: input.payoutId, providerId: input.providerId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { externalTransferId: transfer.id, status: 'paid' };
  }

  async reverseProviderTransfer(input: ReverseTransferInput): Promise<ReverseTransferResult> {
    try {
      const reversal = await this.stripe.transfers.createReversal(
        input.externalTransferId,
        { amount: input.amountMinor },
        { idempotencyKey: input.idempotencyKey },
      );
      return {
        succeeded: true,
        reversedAmountMinor: input.amountMinor,
        externalReversalId: reversal.id,
      };
    } catch (err) {
      // A failed reversal must never crash the caller; the ledger keeps the
      // resulting negative provider payable for later offset.
      return {
        succeeded: false,
        reversedAmountMinor: 0,
        failureReason: errorMessage(err),
      };
    }
  }

  async upgradeSubscription(input: UpgradeSubInput): Promise<SubResult> {
    const priceId = this.proPriceId;
    if (!priceId) {
      throw new AppError(500, 'INTERNAL_ERROR', 'STRIPE_PRO_PRICE_ID is not configured');
    }
    const proratedAmountMinor = calculateProrationMinor(
      input.planPriceMinor,
      input.remainingSeconds,
      input.periodSeconds,
    );
    const customerId =
      input.externalCustomerId ??
      (
        await this.stripe.customers.create(
          { email: input.email, metadata: { providerId: input.providerId } },
          { idempotencyKey: `customer-${input.idempotencyKey}` },
        )
      ).id;
    const subscription = await this.stripe.subscriptions.create(
      {
        customer: customerId,
        items: [{ price: priceId }],
        proration_behavior: 'always_invoice',
        metadata: { providerId: input.providerId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return {
      externalSubscriptionId: subscription.id,
      status: 'active',
      proratedAmountMinor,
      scheduledPlan: null,
    };
  }

  async downgradeSubscriptionAtPeriodEnd(input: DowngradeSubInput): Promise<SubResult> {
    const subscriptionId = input.externalSubscriptionId;
    if (!subscriptionId) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'externalSubscriptionId is required to schedule a Stripe downgrade',
      );
    }
    const subscription = await this.stripe.subscriptions.update(
      subscriptionId,
      { cancel_at_period_end: true },
      { idempotencyKey: `downgrade-${subscriptionId}` },
    );
    return {
      externalSubscriptionId: subscription.id,
      status: 'active',
      proratedAmountMinor: 0,
      scheduledPlan: 'free',
    };
  }

  async createConnectOnboardingLink(
    input: ConnectOnboardInput,
  ): Promise<ConnectOnboardingResult> {
    const accountId =
      input.existingAccountId ??
      (
        await this.stripe.accounts.create({
          type: 'express',
          email: input.email,
          metadata: { providerId: input.providerId },
        })
      ).id;
    const accountLink = await this.stripe.accountLinks.create({
      account: accountId,
      refresh_url: input.refreshUrl,
      return_url: input.returnUrl,
      type: 'account_onboarding',
    });
    return { accountId, onboardingUrl: accountLink.url };
  }

  async createIdentityVerificationSession(
    input: IdentitySessionInput,
  ): Promise<IdentitySessionResult> {
    const session = await this.stripe.identity.verificationSessions.create({
      type: 'document',
      metadata: { providerId: input.providerId },
      return_url: input.returnUrl,
    });
    return { sessionId: session.id, url: session.url ?? input.returnUrl };
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: WebhookHeaderMap,
  ): VerifiedWebhookEvent {
    const signature = readHeader(headers, 'stripe-signature');
    if (!signature) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Missing stripe-signature header');
    }
    if (!this.webhookSecret) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Stripe webhook secret is not configured');
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid Stripe webhook signature');
    }

    const obj = asRecord(event.data.object);
    const metadata = asRecord(obj.metadata);
    const eventType = normalizeStripeEventType(event.type);

    return {
      provider: 'stripe',
      externalEventId: event.id,
      rawEventType: event.type,
      eventType,
      payload: asRecord(event as unknown as Record<string, unknown>),
      bookingId: readString(metadata.bookingId) ?? readString(obj.bookingId),
      providerId: readString(metadata.providerId) ?? readString(obj.providerId),
      externalPaymentId: readId(obj.payment_intent) ?? readId(obj.paymentIntent),
      externalSubscriptionId: readId(obj.subscription),
    };
  }
}
