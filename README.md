# HandyLink

[![CI](https://github.com/altraa92/handylink/actions/workflows/ci.yml/badge.svg)](https://github.com/altraa92/handylink/actions/workflows/ci.yml)

**HandyLink** is a full-stack local services marketplace (cleaning, plumbing, electrical, tutoring) engineered with strict financial integrity, database-enforced scheduling safety, and dual payment adapter support.

## Key Guarantees

- **100% Upfront Escrow:** Every booking collects payment before confirmation (`held` -> `confirmed` -> `completed` / `disputed`) with a 48-hour post-completion auto-release window.
- **Zero Double-Booking (`btree_gist`):** Enforced at the PostgreSQL layer via the `bookings_no_overlap` GiST exclusion constraint on `(provider_id, tstzrange(starts_at, ends_at, '[)'))` for active slot statuses (`held`, `payment_pending_review`, `confirmed`, `in_progress`). Concurrent collisions map SQLSTATE `23P01` to HTTP `409 SLOT_ALREADY_BOOKED`.
- **Immutable Double-Entry Ledger (`Delta = $0.00`):** Every monetary movement posts balanced debit/credit entries enforced by a `DEFERRABLE INITIALLY DEFERRED` balance trigger and append-only immutability triggers (`ledger_transactions`, `ledger_entries`, `audit_logs`). Separate `booking_cash_clearing` and `subscription_cash_clearing` accounts preserve the global accounting invariant at every commit.
- **Config-Switchable Payments (`PAYMENT_PROVIDER=stripe|manual`):** Supports Stripe Checkout + Connect Transfers + Stripe Identity KYC, or a Manual Bank Transfer adapter with admin proof review and bank-reference reconciliation.
- **Free & Pro Provider Subscriptions:** Free tier (10% fee / 3 active listings) and Pro tier (5% fee / 25 active listings) with mid-cycle proration, scheduled downgrades, and a 7-day past-due grace period managed by the BullMQ worker.

## Architecture & Tech Stack

- **Monorepo:** `pnpm` workspaces (`packages/shared`, `apps/api`, `apps/web`), Node.js 22 LTS (`.node-version`), TypeScript 5 (strict)
- **Backend (`apps/api`):** Fastify 5 (`trustProxy: true`), Drizzle ORM, PostgreSQL 16 + PostGIS + `btree_gist`, Redis 7 + BullMQ, Zod, Luxon, Argon2id, AWS S3 SDK, Nodemailer, Stripe SDK
- **Frontend (`apps/web`):** React 19, Vite 6, Tailwind CSS 4, React Router, TanStack Query, Luxon
- **Shared (`packages/shared`):** Integer `BIGINT` minor-unit money math, booking/dispute/subscription state machines, canonical error codes, and strict Zod DTO schemas

## Local Development

### 1. Start Backing Services

Create a local `.env` file with the required environment variables (see `apps/api/src/config/env.ts`), then start the backing services:

```bash
docker compose up -d
```

This starts local PostgreSQL 16 + PostGIS (`5432`), Redis 7 (`6379`), MinIO S3 (`9000` / console `9001`, auto-creating `handylink-public` and `handylink-private`), and Mailpit SMTP (`1025` / web UI `8025`).

### 2. Install, Migrate & Seed

```bash
pnpm install
pnpm --filter @handylink/shared build
pnpm db:migrate
pnpm db:seed
```

`pnpm db:seed` is strictly idempotent and can be re-run safely at any time.

### 3. Run Development Servers

Run each process in its own terminal:

```bash
pnpm --filter @handylink/api dev          # Fastify API on http://localhost:4000
pnpm --filter @handylink/api exec tsx watch src/worker.ts  # BullMQ background worker
pnpm --filter @handylink/web dev          # Vite SPA on http://localhost:5173
```

### 4. Verify Locally

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Seeded Demo Accounts

All seeded accounts share the password **`DemoPass123!`**:

| Role | Email | Details |
| :--- | :--- | :--- |
| Admin | `admin@handylink.local` | Platform admin (KPIs, KYC review, manual payment approval, disputes, payouts) |
| Pro Provider | `pro.provider@handylink.local` | Approved KYC, NYC (`40.7128, -74.0060`), Pro plan (5% fee), 4 active services, 5-star review |
| Free Provider | `free.provider@handylink.local` | Approved KYC, Brooklyn (`40.6782, -73.9442`), Free plan (10% fee), 3 active services (cap) |
| Pending KYC Provider | `pending.provider@handylink.local` | Pending manual KYC review (`Austin, TX`), ready for Admin KYC queue |
| Customer 1 | `customer1@handylink.local` | Verified (`America/New_York`), completed booking `HL-SEED01` |
| Customer 2 | `customer2@handylink.local` | Verified (`Africa/Lagos`), confirmed booking `HL-SEED02` & open dispute `HL-SEED03` |

## Deploy to Render

HandyLink ships with a complete Render Blueprint in [`render.yaml`](render.yaml) and Node 22 pin in [`.node-version`](.node-version):

1. **Create Blueprint:** In the Render Dashboard, choose **New + -> Blueprint** and connect your GitHub repository containing `render.yaml`.
2. **Provisioned Resources:**
   - `handylink-db` (PostgreSQL 16)
   - `handylink-redis` (Render Key Value / Redis)
   - `handylink-api` (Node Web Service — runs `db:migrate` in `preDeployCommand`, health check `/health`, `DATABASE_SSL=true`, `trustProxy: true`)
   - `handylink-worker` (Node Background Worker — BullMQ sweepers & webhook retries)
   - `handylink-web` (Static Site — proxies `/api/*` to `https://handylink-api.onrender.com/api/*` so `SameSite=Lax` refresh cookies remain same-origin, with `/* -> /index.html` SPA fallback)
3. **Verify PostGIS Extension:** Render PostgreSQL 16 databases support PostGIS. `0000_init.sql` runs `CREATE EXTENSION IF NOT EXISTS postgis;` and `CREATE EXTENSION IF NOT EXISTS btree_gist;` automatically during `preDeployCommand`. If your managed database restricts `CREATE EXTENSION`, run it once via the Render Postgres shell as the database owner.
4. **Configure S3 / R2 Object Storage:** Create two buckets (`handylink-public` with public read for service photos/avatars, and `handylink-private` locked private for KYC documents and dispute evidence) in Cloudflare R2 or AWS S3, then set `S3_ENDPOINT`, `S3_PUBLIC_URL`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET_PUBLIC`, and `S3_BUCKET_PRIVATE`.
5. **Configure SMTP (Resend / Postmark / SendGrid):** Set `SMTP_HOST` (e.g. `smtp.resend.com`), `SMTP_PORT` (`465` or `587`), `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM`.
6. **Configure URLs & Optional Payment/OAuth Keys:** Set `APP_URL` (`https://handylink-web.onrender.com`), `API_URL` (`https://handylink-api.onrender.com`), and optionally switch `PAYMENT_PROVIDER=stripe` with `STRIPE_*` keys and `GOOGLE_*` OAuth credentials.
7. **Seed Showcase Data (Optional):** Open the `handylink-api` Render Shell and run:
   ```bash
   pnpm db:seed
   ```
