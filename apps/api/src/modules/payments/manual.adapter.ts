import { createHmac, timingSafeEqual } from 'node:crypto';
import { calculateProrationMinor } from '@handylink/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type {
  CheckoutResult,
  ConnectOnboardInput,
  ConnectOnboardingResult,
  CreateCheckoutInput,
  DowngradeSubInput,
  IdentitySessionInput,
  IdentitySessionResult,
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
} from './provider.interface.js';

export interface ManualAdapterConfig {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  routingNumber?: string;
  webhookSecret?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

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

function computeSignature(rawBody: Buffer | string, secret: string): Buffer {
  return createHmac('sha256', secret).update(rawBody).digest();
}

function normalizeManualEventType(rawType: string): VerifiedWebhookEvent['eventType'] {
  switch (rawType) {
    case 'payment.succeeded':
    case 'payment.failed':
    case 'kyc.verified':
    case 'kyc.requires_input':
    case 'subscription.renewed':
    case 'subscription.renewal_failed':
    case 'subscription.canceled':
      return rawType;
    default:
      return 'unknown';
  }
}

/** Sign a manual-mode webhook body. Returns `sha256=<hex>`. */
export function signManualWebhookPayload(rawBody: Buffer | string, secret: string): string {
  return `sha256=${computeSignature(rawBody, secret).toString('hex')}`;
}

export class ManualTransferProvider implements PaymentProvider {
  readonly name = 'manual' as const;

  private readonly bankName: string;
  private readonly accountName: string;
  private readonly accountNumber: string;
  private readonly routingNumber: string;
  private readonly webhookSecret: string;

  constructor(config: ManualAdapterConfig = {}) {
    this.bankName = config.bankName ?? env.MANUAL_BANK_NAME ?? 'HandyLink Clearing Bank';
    this.accountName =
      config.accountName ?? env.MANUAL_BANK_ACCOUNT_NAME ?? 'HandyLink Escrow Holdings';
    this.accountNumber =
      config.accountNumber ?? env.MANUAL_BANK_ACCOUNT_NUMBER ?? '0012345678';
    this.routingNumber = config.routingNumber ?? env.MANUAL_BANK_ROUTING ?? '021000021';
    this.webhookSecret = config.webhookSecret ?? env.MANUAL_WEBHOOK_SECRET ?? '';
  }

  async createBookingCheckout(input: CreateCheckoutInput): Promise<CheckoutResult> {
    return {
      mode: 'manual_transfer',
      externalPaymentId: `MAN-${input.bookingCode}`,
      bankInstructions: {
        bankName: this.bankName,
        accountName: this.accountName,
        accountNumber: this.accountNumber,
        routingNumber: this.routingNumber,
        reference: input.bookingCode,
        amountMinor: input.amountMinor,
        currency: input.currency,
      },
    };
  }

  async expireCheckoutSession(_externalPaymentId: string): Promise<void> {
    // Manual transfers have no remote session to expire.
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    return {
      externalRefundId: `MAN-REF-${input.bookingId.slice(0, 8)}-${Date.now()}`,
      status: 'succeeded',
    };
  }

  async transferToProvider(input: TransferInput): Promise<TransferResult> {
    const manualRef = input.manualRef?.trim();
    if (!manualRef) {
      throw new AppError(400, 'VALIDATION_ERROR', 'manualRef is required for manual payout');
    }
    return { externalTransferId: manualRef, status: 'paid' };
  }

  async reverseProviderTransfer(_input: ReverseTransferInput): Promise<ReverseTransferResult> {
    return {
      succeeded: false,
      reversedAmountMinor: 0,
      failureReason:
        'Manual bank transfers cannot be reversed automatically; offset via provider payable balance.',
    };
  }

  async upgradeSubscription(input: UpgradeSubInput): Promise<SubResult> {
    const proratedAmountMinor = calculateProrationMinor(
      input.planPriceMinor,
      input.remainingSeconds,
      input.periodSeconds,
    );
    return {
      externalSubscriptionId: `MAN-SUB-${input.providerId.slice(0, 8)}`,
      status: 'active',
      proratedAmountMinor,
      scheduledPlan: null,
    };
  }

  async downgradeSubscriptionAtPeriodEnd(input: DowngradeSubInput): Promise<SubResult> {
    return {
      externalSubscriptionId:
        input.externalSubscriptionId ?? `MAN-SUB-${input.providerId.slice(0, 8)}`,
      status: 'active',
      proratedAmountMinor: 0,
      scheduledPlan: 'free',
    };
  }

  async createConnectOnboardingLink(
    _input: ConnectOnboardInput,
  ): Promise<ConnectOnboardingResult> {
    throw new AppError(
      400,
      'UNSUPPORTED_IN_MANUAL_MODE',
      'Stripe Connect onboarding is not available in manual payment mode',
    );
  }

  async createIdentityVerificationSession(
    _input: IdentitySessionInput,
  ): Promise<IdentitySessionResult> {
    throw new AppError(
      400,
      'UNSUPPORTED_IN_MANUAL_MODE',
      'Identity verification sessions are not available in manual payment mode',
    );
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: WebhookHeaderMap,
  ): VerifiedWebhookEvent {
    if (!this.webhookSecret) {
      throw new AppError(
        400,
        'WEBHOOK_SIGNATURE_INVALID',
        'Manual webhook secret is not configured',
      );
    }
    const header = readHeader(headers, 'x-handylink-signature');
    if (!header) {
      throw new AppError(
        400,
        'WEBHOOK_SIGNATURE_INVALID',
        'Missing x-handylink-signature header',
      );
    }

    const hex = header.startsWith('sha256=') ? header.slice('sha256='.length) : header;
    if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Malformed webhook signature');
    }

    const expected = computeSignature(rawBody, this.webhookSecret);
    const provided = Buffer.from(hex, 'hex');
    // timingSafeEqual throws on length mismatch — check first.
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid manual webhook signature');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'));
    } catch {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Malformed manual webhook payload');
    }
    const payload = asRecord(parsed);
    const rawEventType = readString(payload.type) ?? 'unknown';

    return {
      provider: 'manual',
      externalEventId: readString(payload.id) ?? readString(payload.eventId) ?? 'manual-unknown-event',
      rawEventType,
      eventType: normalizeManualEventType(rawEventType),
      payload,
      bookingId: readId(payload.bookingId),
      providerId: readId(payload.providerId),
      externalPaymentId: readId(payload.externalPaymentId),
      externalSubscriptionId: readId(payload.externalSubscriptionId),
    };
  }
}
