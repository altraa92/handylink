import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webSrc = path.resolve(__dirname, '../../web/src');

function readAllFiles(dir: string): string {
  if (!fs.existsSync(dir)) return '';
  let out = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out += readAllFiles(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) out += `\n// === ${full} ===\n` + fs.readFileSync(full, 'utf8');
  }
  return out;
}

describe('T16 — Frontend Booking Flow & Customer Dashboard', () => {
  it('exports BookingFlowPage, CheckoutReturnPage, and CustomerDashboardPage from feature barrels', () => {
    const bookingBarrel = fs.readFileSync(path.join(webSrc, 'features/booking/index.ts'), 'utf8');
    expect(bookingBarrel).toContain('BookingFlowPage');
    expect(bookingBarrel).toContain('CheckoutReturnPage');

    const customerBarrel = fs.readFileSync(path.join(webSrc, 'features/customer/index.ts'), 'utf8');
    expect(customerBarrel).toContain('CustomerDashboardPage');
  });

  it('implements timezone-aware BookingFlowPage with 10-min CountdownBanner, Stripe redirect, Manual proof upload, and retry payment', () => {
    const bookingCode = readAllFiles(path.join(webSrc, 'features/booking'));
    expect(bookingCode).toContain('/api/v1/services/');
    expect(bookingCode).toContain('/slots');
    expect(bookingCode).toContain('/api/v1/bookings');
    expect(bookingCode).toContain('CountdownBanner');
    expect(bookingCode).toContain('manual-proof');
    expect(bookingCode).toContain('retry-payment');
    expect(bookingCode).toContain('tosVersion');
    expect(bookingCode).toContain('customerTimezone');
    expect(bookingCode).toContain('refetchInterval');
    expect(bookingCode).toContain('expired');
    expect(bookingCode).toContain('payment_pending_review');
    expect(bookingCode).toMatch(/luxon|DateTime/);
    expect(bookingCode).not.toMatch(/:\s*any\b/);
  });

  it('implements CustomerDashboardPage with reschedule, cancel refund preview, confirm completion, disputes + evidence, reviews, and PII erasure', () => {
    const customerCode = readAllFiles(path.join(webSrc, 'features/customer'));
    expect(customerCode).toContain('/api/v1/bookings');
    expect(customerCode).toContain('/reschedule');
    expect(customerCode).toContain('/cancel');
    expect(customerCode).toContain('calculateCancellationSplit');
    expect(customerCode).toContain('/confirm-completion');
    expect(customerCode).toContain('/disputes');
    expect(customerCode).toContain('/evidence');
    expect(customerCode).toContain('/reviews');
    expect(customerCode).toContain('/api/v1/users/me');
    expect(customerCode).toContain('LoadingSkeleton');
    expect(customerCode).toContain('EmptyState');
    expect(customerCode).toContain('ErrorState');
    expect(customerCode).not.toMatch(/:\s*any\b/);
  });
});
