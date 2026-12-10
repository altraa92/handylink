export const USER_ROLES = ['customer', 'provider', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SERVICE_CATEGORIES = ['cleaning', 'plumbing', 'electrical', 'tutoring'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const PAYMENT_PROVIDERS = ['stripe', 'manual'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export const KYC_STATUSES = ['unsubmitted', 'pending_review', 'approved', 'rejected'] as const;
export type KycStatus = (typeof KYC_STATUSES)[number];

export const BOOKING_STATUSES = [
  'held',
  'payment_pending_review',
  'confirmed',
  'in_progress',
  'completed',
  'canceled_by_customer',
  'canceled_by_provider',
  'disputed',
  'expired',
  'orphaned_payment',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ACTIVE_SLOT_BOOKING_STATUSES = [
  'held',
  'payment_pending_review',
  'confirmed',
  'in_progress',
] as const satisfies readonly BookingStatus[];
export type ActiveSlotBookingStatus = (typeof ACTIVE_SLOT_BOOKING_STATUSES)[number];

export const DISPUTE_STATUSES = ['open', 'under_review', 'resolved'] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const DISPUTE_RESOLUTIONS = ['full_refund', 'release_to_provider', 'split'] as const;
export type DisputeResolution = (typeof DISPUTE_RESOLUTIONS)[number];

export const SUBSCRIPTION_PLANS = ['free', 'pro'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

export const SUBSCRIPTION_STATUSES = ['active', 'past_due', 'canceled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const WEBHOOK_STATUSES = ['received', 'processing', 'processed', 'failed', 'dead_lettered'] as const;
export type WebhookStatus = (typeof WEBHOOK_STATUSES)[number];

export const LEDGER_ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
export type LedgerAccountType = (typeof LEDGER_ACCOUNT_TYPES)[number];

export const LEDGER_SYSTEM_ACCOUNTS = {
  BOOKING_CASH_CLEARING: 'booking_cash_clearing',
  SUBSCRIPTION_CASH_CLEARING: 'subscription_cash_clearing',
  ESCROW_HELD_LIABILITY: 'escrow_held_liability',
  PLATFORM_FEE_REVENUE: 'platform_fee_revenue',
  PLATFORM_SUBSCRIPTION_REVENUE: 'platform_subscription_revenue',
  REFUNDS_PAID: 'refunds_paid',
  PAYOUTS_DISBURSED: 'payouts_disbursed',
  PLATFORM_DISPUTE_LOSS: 'platform_dispute_loss',
} as const;

export const LEDGER_REFERENCE_TYPES = [
  'booking_capture',
  'escrow_release',
  'refund',
  'payout',
  'subscription',
  'dispute_resolution',
  'dispute_writeoff',
  'transfer_reversal',
] as const;
export type LedgerReferenceType = (typeof LEDGER_REFERENCE_TYPES)[number];

export const FEE_BPS_BY_PLAN = { free: 1000, pro: 500 } as const;
export const MAX_ACTIVE_SERVICES_BY_PLAN = { free: 3, pro: 25 } as const;

export const BOOKING_TRANSITIONS: Readonly<Record<BookingStatus, readonly BookingStatus[]>> = {
  held: ['payment_pending_review', 'confirmed', 'canceled_by_customer', 'expired'],
  payment_pending_review: ['confirmed', 'canceled_by_customer', 'expired'],
  confirmed: ['in_progress', 'completed', 'canceled_by_customer', 'canceled_by_provider', 'disputed'],
  in_progress: ['completed', 'canceled_by_provider', 'disputed'],
  completed: [],
  disputed: ['completed'],
  expired: ['orphaned_payment'],
  canceled_by_customer: [],
  canceled_by_provider: [],
  orphaned_payment: [],
};

export function canTransitionBooking(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to);
}
