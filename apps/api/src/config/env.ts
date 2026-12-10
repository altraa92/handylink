import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
// dotenv never overrides variables that are already set in process.env.
dotenv.config({ path: path.resolve(here, '../../../../.env'), override: false, quiet: true });

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v));

const boolString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  API_URL: z.string().url().default('http://localhost:4000'),
  PORT: z.coerce.number().int().positive().default(4000),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  COOKIE_SECRET: z.string().min(32),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  PAYMENT_PROVIDER: z.enum(['stripe', 'manual']).default('manual'),
  DEFAULT_CURRENCY: z.string().length(3).default('USD'),
  PRO_PLAN_PRICE_MINOR: z.coerce.number().int().positive().default(2900),
  ALLOW_TEST_HELPERS: boolString,

  STRIPE_SECRET_KEY: optionalString,
  STRIPE_PUBLISHABLE_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_CONNECT_WEBHOOK_SECRET: optionalString,
  STRIPE_PRO_PRICE_ID: optionalString,

  MANUAL_BANK_NAME: optionalString,
  MANUAL_BANK_ACCOUNT_NAME: optionalString,
  MANUAL_BANK_ACCOUNT_NUMBER: optionalString,
  MANUAL_BANK_ROUTING: optionalString,
  MANUAL_WEBHOOK_SECRET: optionalString,

  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_CALLBACK_URL: optionalString,

  S3_ENDPOINT: z.string().default('http://127.0.0.1:9000'),
  S3_PUBLIC_URL: z.string().default('http://127.0.0.1:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default('minioadmin'),
  S3_SECRET_KEY: z.string().default('minioadmin'),
  S3_BUCKET_PUBLIC: z.string().default('handylink-public'),
  S3_BUCKET_PRIVATE: z.string().default('handylink-private'),

  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  EMAIL_FROM: z.string().default('HandyLink <noreply@handylink.local>'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment configuration: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export const env: Env = new Proxy({} as Env, {
  get: (_t, prop: string) => getEnv()[prop as keyof Env],
  has: (_t, prop: string) => prop in getEnv(),
  ownKeys: () => Reflect.ownKeys(getEnv()),
  getOwnPropertyDescriptor: (_t, prop: string) => ({
    enumerable: true,
    configurable: true,
    value: getEnv()[prop as keyof Env],
  }),
});
