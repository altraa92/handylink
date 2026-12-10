/**
 * Payment provider port. All payment operations are expressed in integer minor
 * units and go through this interface so the rest of the app never branches on
 * which provider is configured.
 */

export type PaymentProviderName = 'stripe' | 'manual';

export type WebhookHeaderMap = Readonly<Record<string, string | string[] | undefined>>;

export interface CreateCheckoutInput {
  bookingId: string;
  bookingCode: string;
  serviceTitle: string;
  amountMinor: number;
  currency: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
}

export type CheckoutResult =
  | {
      mode: 'redirect';
      externalPaymentId: string;
      checkoutUrl: string;
      expiresAt: Date;
    }
  | {
      mode: 'manual_transfer';
      externalPaymentId: string;
      bankInstructions: {
        bankName: string;
        accountName: string;
        accountNumber: string;
        routingNumber: string;
        reference: string;
        amountMinor: number;
        currency: string;
      };
    };

export interface RefundInput {
  bookingId: string;
  externalPaymentId: string;
  amountMinor: number;
  reason: string;
  idempotencyKey: string;
}

export interface RefundResult {
  externalRefundId: string;
  status: 'succeeded' | 'pending';
}

export interface TransferInput {
  payoutId: string;
  providerId: string;
  amountMinor: number;
  currency: string;
  destinationAccountId?: string | null;
  manualRef?: string;
  idempotencyKey: string;
}

export interface TransferResult {
  externalTransferId: string;
  status: 'paid' | 'pending';
}

export interface ReverseTransferInput {
  externalTransferId: string;
  amountMinor: number;
  idempotencyKey: string;
}

export interface ReverseTransferResult {
  succeeded: boolean;
  reversedAmountMinor: number;
  externalReversalId?: string;
  failureReason?: string;
}

export interface UpgradeSubInput {
  providerId: string;
  email: string;
  planPriceMinor: number;
  remainingSeconds: number;
  periodSeconds: number;
  externalCustomerId?: string | null;
  idempotencyKey: string;
}

export interface DowngradeSubInput {
  providerId: string;
  externalSubscriptionId?: string | null;
  currentPeriodEnd: Date;
}

export interface SubResult {
  externalSubscriptionId: string;
  status: 'active' | 'past_due' | 'canceled';
  proratedAmountMinor: number;
  scheduledPlan: 'free' | null;
}

export interface ConnectOnboardInput {
  providerId: string;
  email: string;
  existingAccountId?: string | null;
  returnUrl: string;
  refreshUrl: string;
}

export interface ConnectOnboardingResult {
  accountId: string;
  onboardingUrl: string;
}

export interface IdentitySessionInput {
  providerId: string;
  returnUrl: string;
}

export interface IdentitySessionResult {
  sessionId: string;
  url: string;
}

export type NormalizedWebhookEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'kyc.verified'
  | 'kyc.requires_input'
  | 'subscription.renewed'
  | 'subscription.renewal_failed'
  | 'subscription.canceled'
  | 'unknown';

export interface VerifiedWebhookEvent {
  provider: 'stripe' | 'manual';
  externalEventId: string;
  rawEventType: string;
  eventType: NormalizedWebhookEventType;
  payload: Record<string, unknown>;
  bookingId?: string;
  providerId?: string;
  externalPaymentId?: string;
  externalSubscriptionId?: string;
}

export interface PaymentProvider {
  readonly name: 'stripe' | 'manual';

  createBookingCheckout(input: CreateCheckoutInput): Promise<CheckoutResult>;
  expireCheckoutSession(externalPaymentId: string): Promise<void>;
  refundPayment(input: RefundInput): Promise<RefundResult>;
  transferToProvider(input: TransferInput): Promise<TransferResult>;
  reverseProviderTransfer(input: ReverseTransferInput): Promise<ReverseTransferResult>;
  upgradeSubscription(input: UpgradeSubInput): Promise<SubResult>;
  downgradeSubscriptionAtPeriodEnd(input: DowngradeSubInput): Promise<SubResult>;
  createConnectOnboardingLink(input: ConnectOnboardInput): Promise<ConnectOnboardingResult>;
  createIdentityVerificationSession(input: IdentitySessionInput): Promise<IdentitySessionResult>;
  verifyWebhookSignature(rawBody: Buffer | string, headers: WebhookHeaderMap): VerifiedWebhookEvent;
}
