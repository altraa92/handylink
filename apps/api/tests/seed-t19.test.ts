import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '../src/db/index.js';
import {
  bookings,
  disputes,
  providerProfiles,
  reviews,
  services,
  users,
} from '../src/db/schema/index.js';
import { runSeed } from '../src/db/seed.js';
import { verifyGlobalLedgerBalance } from '../src/modules/ledger/ledger.service.js';
import { closeTestResources, resetDatabase } from './setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('T19 — Idempotent Seed, Render Blueprint, CI & README', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestResources();
    await closeDb();
  });

  it('seeds realistic showcase data idempotently with a balanced double-entry ledger (Delta = 0)', async () => {
    await runSeed();

    const [userCount1] = await db.select({ n: count() }).from(users);
    const [serviceCount1] = await db.select({ n: count() }).from(services);
    const [bookingCount1] = await db.select({ n: count() }).from(bookings);
    const [disputeCount1] = await db.select({ n: count() }).from(disputes);
    const [reviewCount1] = await db.select({ n: count() }).from(reviews);

    // Run a second time to prove strict idempotency (no duplicate rows or ledger entries).
    await runSeed();

    const [userCount2] = await db.select({ n: count() }).from(users);
    const [serviceCount2] = await db.select({ n: count() }).from(services);
    const [bookingCount2] = await db.select({ n: count() }).from(bookings);
    const [disputeCount2] = await db.select({ n: count() }).from(disputes);
    const [reviewCount2] = await db.select({ n: count() }).from(reviews);

    expect(userCount2.n).toBe(userCount1.n);
    expect(serviceCount2.n).toBe(serviceCount1.n);
    expect(bookingCount2.n).toBe(bookingCount1.n);
    expect(disputeCount2.n).toBe(disputeCount1.n);
    expect(reviewCount2.n).toBe(reviewCount1.n);

    // Verify all 3 roles & KYC states exist
    const admins = await db.select().from(users).where(eq(users.role, 'admin'));
    const customers = await db.select().from(users).where(eq(users.role, 'customer'));
    const profiles = await db.select().from(providerProfiles);

    expect(admins.length).toBeGreaterThanOrEqual(1);
    expect(customers.length).toBeGreaterThanOrEqual(2);
    expect(profiles.some((p) => p.kycStatus === 'approved' && p.planTier === 'pro')).toBe(true);
    expect(profiles.some((p) => p.kycStatus === 'approved' && p.planTier === 'free')).toBe(true);
    expect(profiles.some((p) => p.kycStatus === 'pending_review')).toBe(true);

    // Verify all 4 categories exist
    const allServices = await db.select().from(services);
    const categories = new Set(allServices.map((s) => s.category));
    expect(categories.has('cleaning')).toBe(true);
    expect(categories.has('plumbing')).toBe(true);
    expect(categories.has('electrical')).toBe(true);
    expect(categories.has('tutoring')).toBe(true);

    // Verify sample bookings, disputes, reviews
    expect(bookingCount1.n).toBeGreaterThanOrEqual(3);
    expect(disputeCount1.n).toBeGreaterThanOrEqual(1);
    expect(reviewCount1.n).toBeGreaterThanOrEqual(1);

    // Verify global ledger accounting equation invariant
    const balance = await verifyGlobalLedgerBalance(db);
    expect(balance.bookingCashInflowMinor).toBeGreaterThan(0);
    expect(balance.deltaMinor).toBe(0);
    expect(balance.subscriptionDeltaMinor).toBe(0);
    expect(balance.isBalanced).toBe(true);
  });

  it('provides Render PaaS Blueprint, Node 22 pin, local-only dev compose, GitHub Actions CI, and README (no unused Dockerfiles)', () => {
    // Unused production Dockerfiles removed for Render-native deployment
    expect(fs.existsSync(path.join(repoRoot, 'apps/api/Dockerfile'))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, 'apps/web/Dockerfile'))).toBe(false);

    // Node 22 version pin
    const nodeVersion = fs.readFileSync(path.join(repoRoot, '.node-version'), 'utf8').trim();
    expect(nodeVersion).toMatch(/^22/);

    // Render Blueprint
    const renderYaml = fs.readFileSync(path.join(repoRoot, 'render.yaml'), 'utf8');
    expect(renderYaml).toContain('handylink-api');
    expect(renderYaml).toContain('handylink-worker');
    expect(renderYaml).toContain('handylink-web');
    expect(renderYaml).toContain('/health');
    expect(renderYaml).toContain('db:migrate');
    expect(renderYaml).toContain('/api/*');
    expect(renderYaml).toContain('/index.html');

    // Local-dev-only docker-compose (backing services only, no prod web/api/caddy containers)
    const compose = fs.readFileSync(path.join(repoRoot, 'docker-compose.yml'), 'utf8');
    expect(compose).toContain('postgis/postgis');
    expect(compose).toContain('redis:7');
    expect(compose).not.toContain('apps/api/Dockerfile');
    expect(compose).not.toContain('apps/web/Dockerfile');

    // GitHub Actions CI
    const ci = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain('postgis/postgis');
    expect(ci).toContain('redis');
    expect(ci).toContain('pnpm lint');
    expect(ci).toContain('pnpm typecheck');
    expect(ci).toContain('db:migrate');
    expect(ci).toContain('db:seed');
    expect(ci).toContain('pnpm test');
    expect(ci).toContain('pnpm build');

    // README documentation
    const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
    expect(readme).toContain('HandyLink');
    expect(readme).toMatch(/Render/i);
    expect(readme).toMatch(/Delta\s*=\s*\$0\.00/i);
    expect(readme).toMatch(/github\.com\/.*actions\/workflows\/ci\.yml\/badge\.svg|CI/i);
    expect(readme).toContain('admin@handylink.local');
  });
});
