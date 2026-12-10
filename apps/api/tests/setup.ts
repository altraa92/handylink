import { Pool } from 'pg';

export function configureTestEnv(): void {
  process.env.NODE_ENV = 'test';
  process.env.APP_URL = process.env.APP_URL || 'http://localhost:5173';
  process.env.API_URL = process.env.API_URL || 'http://localhost:4000';
  process.env.PORT = process.env.PORT || '4001';
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_min_32_characters_long_01';
  process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET || 'test_jwt_refresh_secret_min_32_characters_long_02';
  process.env.COOKIE_SECRET =
    process.env.COOKIE_SECRET || 'test_cookie_secret_min_32_characters_long_00000003';
  process.env.DATABASE_URL =
    process.env.TEST_DATABASE_URL ||
    'postgresql://handylink:handylink_dev@127.0.0.1:5432/handylink_test';
  process.env.REDIS_URL = process.env.TEST_REDIS_URL || 'redis://127.0.0.1:6379/1';
  process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER || 'manual';
  process.env.DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY || 'USD';
  process.env.PRO_PLAN_PRICE_MINOR = process.env.PRO_PLAN_PRICE_MINOR || '2900';
  process.env.ALLOW_TEST_HELPERS = 'true';
  process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_dummy_1234567890';
  process.env.STRIPE_PUBLISHABLE_KEY =
    process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_dummy_1234567890';
  process.env.STRIPE_WEBHOOK_SECRET =
    process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_dummy_secret_1234567890';
  process.env.STRIPE_CONNECT_WEBHOOK_SECRET =
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET || 'whsec_test_connect_secret_1234567890';
  process.env.STRIPE_PRO_PRICE_ID = process.env.STRIPE_PRO_PRICE_ID || 'price_test_pro_monthly';
  process.env.MANUAL_BANK_NAME = process.env.MANUAL_BANK_NAME || 'HandyLink Clearing Bank';
  process.env.MANUAL_BANK_ACCOUNT_NAME =
    process.env.MANUAL_BANK_ACCOUNT_NAME || 'HandyLink Escrow Holdings';
  process.env.MANUAL_BANK_ACCOUNT_NUMBER =
    process.env.MANUAL_BANK_ACCOUNT_NUMBER || '0012345678';
  process.env.MANUAL_BANK_ROUTING = process.env.MANUAL_BANK_ROUTING || '021000021';
  process.env.MANUAL_WEBHOOK_SECRET =
    process.env.MANUAL_WEBHOOK_SECRET || 'manual_whsec_test_secret_32_chars_min';
  process.env.S3_ENDPOINT = process.env.S3_ENDPOINT || 'http://127.0.0.1:9000';
  process.env.S3_PUBLIC_URL = process.env.S3_PUBLIC_URL || 'http://127.0.0.1:9000';
  process.env.S3_REGION = process.env.S3_REGION || 'us-east-1';
  process.env.S3_ACCESS_KEY = process.env.S3_ACCESS_KEY || 'minioadmin';
  process.env.S3_SECRET_KEY = process.env.S3_SECRET_KEY || 'minioadmin';
  process.env.S3_BUCKET_PUBLIC = process.env.S3_BUCKET_PUBLIC || 'handylink-public';
  process.env.S3_BUCKET_PRIVATE = process.env.S3_BUCKET_PRIVATE || 'handylink-private';
  process.env.SMTP_HOST = process.env.SMTP_HOST || '127.0.0.1';
  process.env.SMTP_PORT = process.env.SMTP_PORT || '1025';
  process.env.EMAIL_FROM = process.env.EMAIL_FROM || 'HandyLink <noreply@handylink.local>';
}

configureTestEnv();

let pool: Pool | null = null;

export function getTestPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 25,
    });
  }
  return pool;
}

export const ALL_APP_TABLES = [
  'audit_logs',
  'notifications',
  'webhook_events',
  'provider_subscriptions',
  'payouts',
  'ledger_entries',
  'ledger_transactions',
  'ledger_accounts',
  'dispute_evidence',
  'disputes',
  'reviews',
  'bookings',
  'services',
  'provider_availability_exceptions',
  'provider_weekly_availability',
  'provider_profiles',
  'user_consents',
  'auth_tokens',
  'users',
] as const;

export async function resetDatabase(): Promise<void> {
  const db = getTestPool();
  await db.query(`TRUNCATE TABLE ${ALL_APP_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}

export async function closeTestResources(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
