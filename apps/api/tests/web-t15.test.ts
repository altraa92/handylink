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

describe('T15 — Frontend Foundation: API Client, Auth, Legal & Discovery/Search', () => {
  it('provides typed API client with silent 401 refresh, Auth context, and shared UI state components', () => {
    const apiCode = readAllFiles(path.join(webSrc, 'api'));
    expect(apiCode).toContain('/api/v1/auth/refresh');
    expect(apiCode).toContain('credentials');
    expect(apiCode).toContain('Authorization');

    const compCode = readAllFiles(path.join(webSrc, 'components'));
    expect(compCode).toMatch(/LoadingSkeleton|LoadingState/);
    expect(compCode).toMatch(/EmptyState/);
    expect(compCode).toMatch(/ErrorState/);
    expect(compCode).toMatch(/ProtectedRoute/);
    expect(compCode).toMatch(/NotificationBell/);
  });

  it('implements Auth pages (18+ age gate, ToS links, Google OAuth, verify, reset) & all 3 Legal pages', () => {
    const authCode = readAllFiles(path.join(webSrc, 'features/auth'));
    expect(authCode).toContain('/api/v1/auth/register');
    expect(authCode).toContain('/api/v1/auth/login');
    expect(authCode).toContain('/api/v1/auth/verify-email');
    expect(authCode).toContain('/api/v1/auth/forgot-password');
    expect(authCode).toContain('/api/v1/auth/reset-password');
    expect(authCode).toContain('/api/v1/auth/google');
    expect(authCode).toContain('isAdultConfirmed');
    expect(authCode).toContain('/legal/terms');
    expect(authCode).toContain('/legal/privacy');

    const legalCode = readAllFiles(path.join(webSrc, 'features/legal'));
    expect(legalCode).toMatch(/independent contractor/i);
    expect(legalCode).toMatch(/marketplace/i);

    const appCode = fs.readFileSync(path.join(webSrc, 'App.tsx'), 'utf8');
    expect(appCode).toContain('/legal/terms');
    expect(appCode).toContain('/legal/privacy');
    expect(appCode).toContain('/legal/contractor-terms');
    expect(appCode).toContain('/services/:id');
    expect(appCode).toContain('/services/:id/book');
    expect(appCode).toContain('/bookings/:id/checkout-return');
    expect(appCode).toContain('/customer');
    expect(appCode).toContain('/provider');
    expect(appCode).toContain('/admin');
  });

  it('implements Discovery/Search with category, price, rating, distance/location filters, Pro badge & Service Detail + Reviews', () => {
    const discCode = readAllFiles(path.join(webSrc, 'features/discovery'));
    expect(discCode).toContain('/api/v1/services');
    expect(discCode).toContain('category');
    expect(discCode).toContain('minPrice');
    expect(discCode).toContain('maxPrice');
    expect(discCode).toContain('minRating');
    expect(discCode).toContain('radiusKm');
    expect(discCode).toContain('recommended');
    expect(discCode).toContain('/reviews');
    expect(discCode).toMatch(/Pro/i);
  });

  it('provides clean placeholder feature barrels for parallel Wave 11 (booking, customer, provider, admin)', () => {
    for (const rel of [
      'features/booking/index.ts',
      'features/customer/index.ts',
      'features/provider/index.ts',
      'features/admin/index.ts',
    ]) {
      expect(fs.existsSync(path.join(webSrc, rel)), `Missing barrel: ${rel}`).toBe(true);
    }
  });
});
