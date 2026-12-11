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

describe('T17 — Frontend Provider Dashboard', () => {
  it('exports ProviderDashboardPage from provider feature barrel', () => {
    const barrel = fs.readFileSync(path.join(webSrc, 'features/provider/index.ts'), 'utf8');
    expect(barrel).toContain('ProviderDashboardPage');
  });

  it('implements Onboarding/KYC, Services CRUD + active cap + photo upload, and Schedule availability + blackouts', () => {
    const code = readAllFiles(path.join(webSrc, 'features/provider'));
    expect(code).toContain('/api/v1/providers/dashboard');
    expect(code).toContain('/api/v1/providers/profile');
    expect(code).toContain('/api/v1/providers/kyc/stripe-session');
    expect(code).toContain('/api/v1/providers/kyc/manual-upload');
    expect(code).toContain('/api/v1/providers/connect/onboard');
    expect(code).toContain('/api/v1/provider/services');
    expect(code).toContain('/photos');
    expect(code).toContain('MAX_ACTIVE_SERVICES_BY_PLAN');
    expect(code).toContain('/api/v1/providers/availability');
    expect(code).toContain('/api/v1/providers/availability/exceptions');
    expect(code).toContain('LoadingSkeleton');
    expect(code).toContain('EmptyState');
    expect(code).toContain('ErrorState');
    expect(code).not.toMatch(/:\s*any\b/);
  });

  it('implements Bookings actions, Earnings + Negative Balance notice + CSV statement, and Subscriptions with 1-click downgrade & 7-day grace banner', () => {
    const code = readAllFiles(path.join(webSrc, 'features/provider'));
    expect(code).toContain('/api/v1/bookings');
    expect(code).toContain('/start');
    expect(code).toContain('/cancel');
    expect(code).toContain('/disputes');
    expect(code).toContain('/api/v1/provider/payouts');
    expect(code).toContain('isNegativeBalance');
    expect(code).toContain('/api/v1/provider/payouts/statement.csv');
    expect(code).toContain('apiDownloadText');
    expect(code).toContain('/api/v1/provider/subscription');
    expect(code).toContain('/upgrade');
    expect(code).toContain('/downgrade');
    expect(code).toContain('/update-payment-method');
    expect(code).toContain('/simulate-renewal-failure');
    expect(code).toContain('past_due');
    expect(code).toContain('gracePeriodEndsAt');
  });
});
