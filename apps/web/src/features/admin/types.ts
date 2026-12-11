import type {
  BookingStatus,
  DisputeResolution,
  DisputeStatus,
  KycStatus,
  LedgerReferenceType,
  PaymentProviderName,
  UserRole,
  WebhookStatus,
} from '@handylink/shared';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

export interface GlobalLedgerBalance {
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

export interface AdminKpis {
  totalUsers: number;
  totalProviders: number;
  pendingKycCount: number;
  totalBookings: number;
  openDisputesCount: number;
  deadLetterWebhooksCount: number;
  ledger: GlobalLedgerBalance;
}

export interface PendingKycProvider {
  providerId: string;
  email: string;
  fullName: string;
  kycStatus: KycStatus;
  kycMethod: 'stripe_identity' | 'manual_upload' | null;
  updatedAt: string;
}

export interface PendingKycResponse {
  providers: PendingKycProvider[];
}

export interface KycDocumentUrlResponse {
  url: string;
  expiresInSeconds: number;
}

export interface AdminBooking {
  id: string;
  bookingCode: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  holdExpiresAt: string | null;
  autoReleaseAt: string | null;
  fundsReleasedAt: string | null;
  completedAt: string | null;
  paymentProvider: PaymentProviderName | null;
  externalPaymentId: string | null;
  manualProofS3Key: string | null;
  manualBankRef: string | null;
  manualRejectionReason: string | null;
  currency: string;
  priceMinor: number;
  platformFeeBps: number | null;
  customerTimezone: string;
  providerTimezone: string;
  createdAt: string;
  updatedAt: string;
  serviceTitle: string;
  customerName: string;
  customerEmail: string;
  providerName: string;
  providerEmail: string;
}

export interface AdminBookingListResponse {
  data: AdminBooking[];
  meta: PageMeta;
}

export interface AdminDispute {
  id: string;
  bookingId: string;
  openedByUserId: string;
  openedAfterRelease: boolean;
  reason: string;
  status: DisputeStatus;
  resolution: DisputeResolution | null;
  refundAmountMinor: number | null;
  releaseAmountMinor: number | null;
  resolvedByAdminId: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminDisputeListResponse {
  disputes: AdminDispute[];
}

export interface ResolveDisputePayload {
  resolution: DisputeResolution;
  refundAmountMinor?: number;
  releaseAmountMinor?: number;
  resolutionNotes: string;
}

export interface DisputeWriteOffPayload {
  amountMinor: number;
  notes: string;
}

export interface EligiblePayoutProvider {
  providerId: string;
  fullName: string;
  email: string;
  payableBalanceMinor: number;
  stripeAccountId: string | null;
}

export interface PayoutRecord {
  id: string;
  providerId: string;
  amountMinor: number;
  currency: string;
  paymentProvider: PaymentProviderName;
  externalTransferId: string | null;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  ledgerTransactionId: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface AdminPayoutsResponse {
  eligibleProviders: EligiblePayoutProvider[];
  payouts: PayoutRecord[];
}

export interface DisbursePayoutPayload {
  providerId: string;
  amountMinor?: number;
  manualRef?: string;
}

export interface LedgerLeg {
  accountCode: string;
  direction: 'debit' | 'credit';
  amountMinor: number;
}

export interface LedgerTransaction {
  id: string;
  idempotencyKey: string;
  referenceType: LedgerReferenceType;
  referenceId: string;
  description: string;
  createdAt: string;
  entries: LedgerLeg[];
}

export interface AdminLedgerResponse {
  balance: GlobalLedgerBalance;
  transactions: LedgerTransaction[];
}

export interface WebhookEventRow {
  id: string;
  provider: PaymentProviderName;
  externalEventId: string;
  eventType: string;
  signatureVerified: boolean;
  status: WebhookStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextRetryAt: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface WebhookEventListResponse {
  data: WebhookEventRow[];
  meta: PageMeta;
}

export interface AdminUserRow {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  timezone: string;
  emailVerifiedAt: string | null;
  isAdultConfirmed: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserListResponse {
  data: AdminUserRow[];
  meta: PageMeta;
}

export interface AuditLogRow {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadataJson: Record<string, unknown>;
  ipHash: string | null;
  createdAt: string;
}

export interface AuditLogListResponse {
  data: AuditLogRow[];
  meta: PageMeta;
}
