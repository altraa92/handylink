import type {
  BookingStatus,
  KycStatus,
  ServiceCategory,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@handylink/shared';

/** Cancellation policy stored on a provider profile. */
export interface CancellationPolicyDto {
  fullRefundHours: number;
  partialRefundHours: number;
  partialRefundBps: number;
}

/** Provider profile returned by the dashboard endpoint. */
export interface ProviderProfileDto {
  userId: string;
  bio: string | null;
  cityLabel: string | null;
  lat: number | null;
  lng: number | null;
  serviceRadiusKm: number;
  kycStatus: KycStatus;
  kycMethod: 'stripe_identity' | 'manual_upload' | null;
  stripeIdentitySessionId: string | null;
  kycDocS3Key: string | null;
  kycDocPurgeAt: string | null;
  kycReviewedBy: string | null;
  kycReviewedAt: string | null;
  kycRejectionReason: string | null;
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  cancellationPolicy: CancellationPolicyDto;
  cancellationStrikes: number;
  planTier: SubscriptionPlan;
  avgRating: string;
  reviewCount: number;
  createdAt: string;
  updatedAt: string;
}

/** One weekly availability row (minutes since midnight, UTC-free wall clock). */
export interface WeeklyAvailabilitySlotDto {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

/** One-off blackout window. */
export interface AvailabilityExceptionDto {
  id: string;
  providerId: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
  createdAt: string;
}

/** Full provider onboarding/dashboard payload. */
export interface ProviderDashboardResponse {
  profile: ProviderProfileDto;
  weeklyAvailability: WeeklyAvailabilitySlotDto[];
  exceptions: AvailabilityExceptionDto[];
  activeServiceCount: number;
}

/** Provider-owned service listing. */
export interface ProviderServiceDto {
  id: string;
  providerId: string;
  category: ServiceCategory;
  title: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  photos: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Booking row as returned by `GET /api/v1/bookings`. */
export interface ProviderBookingDto {
  id: string;
  bookingCode: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  priceMinor: number;
  currency: string;
  customerTimezone: string;
  providerTimezone: string;
  createdAt: string;
}

/** Provider-facing payout history record. */
export interface ProviderPayoutDto {
  id: string;
  providerId: string;
  amountMinor: number;
  currency: string;
  paymentProvider: 'stripe' | 'manual';
  externalTransferId: string | null;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  ledgerTransactionId: string | null;
  paidAt: string | null;
  createdAt: string;
}

/** Provider-facing payout overview. */
export interface ProviderPayoutsResponse {
  providerId: string;
  currency: string;
  payableBalanceMinor: number;
  isNegativeBalance: boolean;
  payouts: ProviderPayoutDto[];
}

/** Persisted provider subscription record. */
export interface ProviderSubscriptionRecordDto {
  id: string;
  providerId: string;
  plan: SubscriptionPlan;
  scheduledPlan: SubscriptionPlan | null;
  status: SubscriptionStatus;
  paymentProvider: 'stripe' | 'manual';
  externalSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  gracePeriodEndsAt: string | null;
  graceRemindersSent: number;
  createdAt: string;
  updatedAt: string;
}

/** Provider subscription view with derived plan entitlements. */
export interface ProviderSubscriptionResponse {
  subscription: ProviderSubscriptionRecordDto;
  planTier: SubscriptionPlan;
  feeBps: number;
  maxActiveServices: number;
  proPlanPriceMinor: number;
}

/** Result of a KYC Stripe Identity session request. */
export interface KycSessionResponse {
  sessionId: string;
  url: string;
}

/** Result of a Stripe Connect onboarding link request. */
export interface ConnectOnboardResponse {
  accountId: string;
  onboardingUrl: string;
}

/** Result of a service photo upload. */
export interface ServicePhotoResponse {
  key: string;
  publicUrl: string;
  photos: string[];
}
