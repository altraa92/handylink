import { describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES,
  ERROR_CODES,
  FEE_BPS_BY_PLAN,
  MAX_ACTIVE_SERVICES_BY_PLAN,
  calculateCancellationSplit,
  calculatePlatformFeeMinor,
  calculateProrationMinor,
  canTransitionBooking,
  cancellationPolicySchema,
  createBookingSchema,
  createReviewSchema,
  createServiceSchema,
  disbursePayoutSchema,
  formatMinorUsd,
  loginSchema,
  openDisputeSchema,
  providerProfileUpdateSchema,
  registerSchema,
  rescheduleBookingSchema,
  resolveDisputeSchema,
  serviceSearchQuerySchema,
  weeklyAvailabilitySchema,
} from '@handylink/shared';

describe('T2 — Shared Money Math, State Machines, Errors & Strict Zod Schemas', () => {
  describe('money.ts', () => {
    it('calculates platform fees in integer minor units with exact rounding and rejects invalid inputs', () => {
      expect(calculatePlatformFeeMinor(10000, 1000)).toBe(1000); // $100 @ 10% = $10
      expect(calculatePlatformFeeMinor(10000, 500)).toBe(500); // $100 @ 5% = $5
      expect(calculatePlatformFeeMinor(6000, 1000)).toBe(600); // $60 @ 10% = $6
      expect(calculatePlatformFeeMinor(3333, 500)).toBe(167); // 166.65 -> 167
      expect(calculatePlatformFeeMinor(0, 1000)).toBe(0);
      expect(calculatePlatformFeeMinor(10000, 0)).toBe(0);

      expect(() => calculatePlatformFeeMinor(-1, 1000)).toThrow(RangeError);
      expect(() => calculatePlatformFeeMinor(99.5, 1000)).toThrow(RangeError);
      expect(() => calculatePlatformFeeMinor(10000, -10)).toThrow(RangeError);
      expect(() => calculatePlatformFeeMinor(10000, 10001)).toThrow(RangeError);
      expect(() => calculatePlatformFeeMinor(10000, 500.5)).toThrow(RangeError);
    });

    it('calculates tiered cancellation splits with 0% fee on refunded portion and exact sum invariant', () => {
      const policy = { fullRefundHours: 48, partialRefundHours: 24, partialRefundBps: 5000 };

      // >= 48h -> 100% refund, $0 fee
      const full = calculateCancellationSplit(10000, 1000, policy, 48);
      expect(full).toEqual({
        refundMinor: 10000,
        nonRefundedMinor: 0,
        platformFeeMinor: 0,
        providerNetMinor: 0,
      });

      // 24h..48h -> 50% refund ($0 fee on refund), 10% fee on remaining $50 ($5), provider gets $45
      const partial = calculateCancellationSplit(10000, 1000, policy, 36);
      expect(partial).toEqual({
        refundMinor: 5000,
        nonRefundedMinor: 5000,
        platformFeeMinor: 500,
        providerNetMinor: 4500,
      });
      expect(partial.refundMinor + partial.platformFeeMinor + partial.providerNetMinor).toBe(10000);

      // Pro 5% fee on 40% refund / 60% kept ($100 -> $40 refund, $60 kept -> $3 fee, $57 provider)
      const partialPro = calculateCancellationSplit(
        10000,
        500,
        { fullRefundHours: 48, partialRefundHours: 24, partialRefundBps: 4000 },
        24,
      );
      expect(partialPro).toEqual({
        refundMinor: 4000,
        nonRefundedMinor: 6000,
        platformFeeMinor: 300,
        providerNetMinor: 5700,
      });

      // < 24h -> 0% refund, full fee + provider net
      const noRefund = calculateCancellationSplit(10000, 1000, policy, 12);
      expect(noRefund).toEqual({
        refundMinor: 0,
        nonRefundedMinor: 10000,
        platformFeeMinor: 1000,
        providerNetMinor: 9000,
      });

      // Odd minor-unit amount still conserves every cent
      const odd = calculateCancellationSplit(9999, 500, policy, 30);
      expect(odd.refundMinor + odd.platformFeeMinor + odd.providerNetMinor).toBe(9999);

      // Rejects invalid policy/amount
      expect(() => calculateCancellationSplit(0, 1000, policy, 30)).toThrow(RangeError);
      expect(() =>
        calculateCancellationSplit(
          10000,
          1000,
          { fullRefundHours: 12, partialRefundHours: 24, partialRefundBps: 5000 },
          30,
        ),
      ).toThrow(RangeError);
    });

    it('calculates subscription proration and formats USD minor units accurately', () => {
      expect(calculateProrationMinor(2900, 15 * 86400, 30 * 86400)).toBe(1450);
      expect(calculateProrationMinor(2900, 0, 30 * 86400)).toBe(0);
      expect(calculateProrationMinor(2900, 30 * 86400, 30 * 86400)).toBe(2900);
      expect(() => calculateProrationMinor(2900, -1, 30 * 86400)).toThrow(RangeError);
      expect(() => calculateProrationMinor(2900, 31 * 86400, 30 * 86400)).toThrow(RangeError);
      expect(() => calculateProrationMinor(2900, 10, 0)).toThrow(RangeError);

      expect(formatMinorUsd(10000)).toBe('$100.00');
      expect(formatMinorUsd(-5000)).toBe('-$50.00');
      expect(formatMinorUsd(5)).toBe('$0.05');
      expect(formatMinorUsd(0)).toBe('$0.00');
      expect(() => formatMinorUsd(12.34)).toThrow(RangeError);
    });
  });

  describe('states.ts & errors.ts', () => {
    it('exports plan limits, fee bps, booking statuses, error codes, and enforces state transitions', () => {
      expect(FEE_BPS_BY_PLAN).toEqual({ free: 1000, pro: 500 });
      expect(MAX_ACTIVE_SERVICES_BY_PLAN).toEqual({ free: 3, pro: 25 });
      expect(BOOKING_STATUSES).toHaveLength(10);
      expect(ERROR_CODES.SLOT_ALREADY_BOOKED).toBe('SLOT_ALREADY_BOOKED');
      expect(ERROR_CODES.AGE_GATE_REQUIRED).toBe('AGE_GATE_REQUIRED');

      expect(canTransitionBooking('held', 'confirmed')).toBe(true);
      expect(canTransitionBooking('held', 'payment_pending_review')).toBe(true);
      expect(canTransitionBooking('held', 'expired')).toBe(true);
      expect(canTransitionBooking('expired', 'orphaned_payment')).toBe(true);
      expect(canTransitionBooking('expired', 'confirmed')).toBe(false);
      expect(canTransitionBooking('completed', 'canceled_by_customer')).toBe(false);
      expect(canTransitionBooking('confirmed', 'disputed')).toBe(true);
      expect(canTransitionBooking('disputed', 'completed')).toBe(true);
      expect(canTransitionBooking('canceled_by_customer', 'confirmed')).toBe(false);
    });
  });

  describe('Zod schemas (strict validation & edge cases)', () => {
    it('enforces registerSchema 18+ age gate, blocks admin signup, validates IANA timezone & strictness', () => {
      const valid = registerSchema.safeParse({
        email: 'jane@example.com',
        password: 'StrongPassword123!',
        fullName: 'Jane Doe',
        role: 'customer',
        timezone: 'America/New_York',
        isAdultConfirmed: true,
        tosVersion: '2026-01',
        privacyVersion: '2026-01',
      });
      expect(valid.success).toBe(true);

      // 18+ false must fail
      expect(
        registerSchema.safeParse({
          email: 'minor@example.com',
          password: 'StrongPassword123!',
          fullName: 'Young User',
          role: 'customer',
          isAdultConfirmed: false,
          tosVersion: '2026-01',
          privacyVersion: '2026-01',
        }).success,
      ).toBe(false);

      // Admin self-registration must fail
      expect(
        registerSchema.safeParse({
          email: 'hack@example.com',
          password: 'StrongPassword123!',
          fullName: 'Bad Actor',
          role: 'admin',
          isAdultConfirmed: true,
          tosVersion: '2026-01',
          privacyVersion: '2026-01',
        }).success,
      ).toBe(false);

      // Invalid IANA timezone must fail
      expect(
        registerSchema.safeParse({
          email: 'tz@example.com',
          password: 'StrongPassword123!',
          fullName: 'Bad TZ',
          role: 'provider',
          timezone: 'Mars/Olympus',
          isAdultConfirmed: true,
          tosVersion: '2026-01',
          privacyVersion: '2026-01',
        }).success,
      ).toBe(false);

      // Short password & empty email fail
      expect(loginSchema.safeParse({ email: '', password: '' }).success).toBe(false);
    });

    it('rejects client-tampered price/fee fields on createBookingSchema (strict)', () => {
      const validPayload = {
        serviceId: '11111111-1111-4111-8111-111111111111',
        startsAtUtc: '2026-07-01T14:00:00Z',
        customerTimezone: 'Africa/Lagos',
        tosVersion: '2026-01',
      };
      expect(createBookingSchema.safeParse(validPayload).success).toBe(true);

      // Tampering with price or fee MUST be rejected
      expect(createBookingSchema.safeParse({ ...validPayload, price: 1 }).success).toBe(false);
      expect(createBookingSchema.safeParse({ ...validPayload, priceMinor: 100 }).success).toBe(
        false,
      );
      expect(createBookingSchema.safeParse({ ...validPayload, platformFeeBps: 0 }).success).toBe(
        false,
      );

      // Invalid IANA timezone rejected
      expect(
        createBookingSchema.safeParse({ ...validPayload, customerTimezone: 'Not/A_Zone' }).success,
      ).toBe(false);

      // Reschedule rejects extra fields
      expect(
        rescheduleBookingSchema.safeParse({
          startsAtUtc: '2026-07-02T14:00:00Z',
          priceMinor: 1,
        }).success,
      ).toBe(false);
    });

    it('validates service, search, review, dispute, policy, availability, profile & payout schemas', () => {
      expect(
        createServiceSchema.safeParse({
          category: 'cleaning',
          title: 'Deep Home Clean',
          description: 'Thorough deep cleaning of kitchen, bathrooms, and living areas.',
          priceMinor: 12000,
          durationMinutes: 120,
        }).success,
      ).toBe(true);

      // Non-integer price or too-long title rejected
      expect(
        createServiceSchema.safeParse({
          category: 'cleaning',
          title: 'x'.repeat(121),
          description: 'Valid description long enough',
          priceMinor: 12000,
          durationMinutes: 60,
        }).success,
      ).toBe(false);
      expect(
        createServiceSchema.safeParse({
          category: 'cleaning',
          title: 'Valid Title',
          description: 'Valid description long enough',
          priceMinor: 120.5,
          durationMinutes: 60,
        }).success,
      ).toBe(false);

      // Search query coerces numeric strings cleanly
      const search = serviceSearchQuerySchema.parse({
        category: 'plumbing',
        minPrice: '5000',
        maxPrice: '20000',
        lat: '40.7484',
        lng: '-73.9857',
        radiusKm: '25',
      });
      expect(search.minPrice).toBe(5000);
      expect(search.sort).toBe('recommended');
      expect(search.page).toBe(1);

      // Reviews bounded 1..5
      expect(createReviewSchema.safeParse({ rating: 5, comment: 'Great job' }).success).toBe(true);
      expect(createReviewSchema.safeParse({ rating: 6 }).success).toBe(false);
      expect(createReviewSchema.safeParse({ rating: 0 }).success).toBe(false);

      // Disputes
      expect(openDisputeSchema.safeParse({ reason: 'short' }).success).toBe(false);
      expect(
        resolveDisputeSchema.safeParse({
          resolution: 'split',
          resolutionNotes: 'Missing split amounts',
        }).success,
      ).toBe(false);
      expect(
        resolveDisputeSchema.safeParse({
          resolution: 'split',
          refundAmountMinor: 4000,
          releaseAmountMinor: 6000,
          resolutionNotes: 'Partial work completed as documented.',
        }).success,
      ).toBe(true);

      // Cancellation policy requires fullRefundHours >= partialRefundHours
      expect(
        cancellationPolicySchema.safeParse({
          fullRefundHours: 12,
          partialRefundHours: 24,
          partialRefundBps: 5000,
        }).success,
      ).toBe(false);

      // Weekly availability requires endMinute > startMinute
      expect(
        weeklyAvailabilitySchema.safeParse([{ dayOfWeek: 1, startMinute: 600, endMinute: 600 }])
          .success,
      ).toBe(false);
      expect(
        weeklyAvailabilitySchema.safeParse([{ dayOfWeek: 1, startMinute: 540, endMinute: 1020 }])
          .success,
      ).toBe(true);

      // Provider profile & payout
      expect(
        providerProfileUpdateSchema.safeParse({
          bio: 'Experienced electrician',
          cityLabel: 'Austin, TX',
          lat: 30.2672,
          lng: -97.7431,
          serviceRadiusKm: 30,
        }).success,
      ).toBe(true);

      expect(
        disbursePayoutSchema.safeParse({
          providerId: '11111111-1111-4111-8111-111111111111',
          amountMinor: 5000,
          manualRef: 'WIRE-2026-0001',
        }).success,
      ).toBe(true);
      expect(
        disbursePayoutSchema.safeParse({
          providerId: '11111111-1111-4111-8111-111111111111',
          amountMinor: -100,
        }).success,
      ).toBe(false);
    });
  });
});
