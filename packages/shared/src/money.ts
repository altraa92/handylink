export interface CancellationPolicy {
  fullRefundHours: number;
  partialRefundHours: number;
  partialRefundBps: number;
}

export interface CancellationSplit {
  refundMinor: number;
  nonRefundedMinor: number;
  platformFeeMinor: number;
  providerNetMinor: number;
}

function assertFeeBps(feeBps: number): void {
  if (!Number.isSafeInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new RangeError('feeBps must be an integer between 0 and 10000');
  }
}

export function calculatePlatformFeeMinor(netMinor: number, feeBps: number): number {
  if (!Number.isSafeInteger(netMinor) || netMinor < 0) {
    throw new RangeError('netMinor must be a non-negative safe integer');
  }
  assertFeeBps(feeBps);
  return Math.round((netMinor * feeBps) / 10_000);
}

export function calculateCancellationSplit(
  priceMinor: number,
  feeBps: number,
  policy: CancellationPolicy,
  hoursUntilStart: number,
): CancellationSplit {
  if (!Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
    throw new RangeError('priceMinor must be a positive safe integer');
  }
  assertFeeBps(feeBps);
  if (!Number.isFinite(hoursUntilStart)) {
    throw new RangeError('hoursUntilStart must be finite');
  }
  if (
    !Number.isFinite(policy.fullRefundHours) ||
    !Number.isFinite(policy.partialRefundHours) ||
    policy.partialRefundHours < 0 ||
    policy.fullRefundHours < policy.partialRefundHours
  ) {
    throw new RangeError('policy requires fullRefundHours >= partialRefundHours >= 0');
  }
  if (
    !Number.isSafeInteger(policy.partialRefundBps) ||
    policy.partialRefundBps < 0 ||
    policy.partialRefundBps > 10_000
  ) {
    throw new RangeError('partialRefundBps must be an integer between 0 and 10000');
  }

  if (hoursUntilStart >= policy.fullRefundHours) {
    return { refundMinor: priceMinor, nonRefundedMinor: 0, platformFeeMinor: 0, providerNetMinor: 0 };
  }
  if (hoursUntilStart >= policy.partialRefundHours) {
    const refundMinor = Math.round((priceMinor * policy.partialRefundBps) / 10_000);
    const nonRefundedMinor = priceMinor - refundMinor;
    const platformFeeMinor = calculatePlatformFeeMinor(nonRefundedMinor, feeBps);
    return {
      refundMinor,
      nonRefundedMinor,
      platformFeeMinor,
      providerNetMinor: nonRefundedMinor - platformFeeMinor,
    };
  }
  const platformFeeMinor = calculatePlatformFeeMinor(priceMinor, feeBps);
  return {
    refundMinor: 0,
    nonRefundedMinor: priceMinor,
    platformFeeMinor,
    providerNetMinor: priceMinor - platformFeeMinor,
  };
}

export function calculateProrationMinor(
  planPriceMinor: number,
  remainingSeconds: number,
  periodSeconds: number,
): number {
  if (!Number.isSafeInteger(planPriceMinor) || planPriceMinor <= 0) {
    throw new RangeError('planPriceMinor must be a positive safe integer');
  }
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
    throw new RangeError('periodSeconds must be positive');
  }
  if (!Number.isFinite(remainingSeconds) || remainingSeconds < 0 || remainingSeconds > periodSeconds) {
    throw new RangeError('remainingSeconds must be within 0..periodSeconds');
  }
  return Math.round((planPriceMinor * remainingSeconds) / periodSeconds);
}

export function formatMinorUsd(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError('amountMinor must be a safe integer');
  }
  const abs = Math.abs(amountMinor);
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const cents = String(abs % 100).padStart(2, '0');
  return `${amountMinor < 0 ? '-' : ''}$${dollars}.${cents}`;
}
