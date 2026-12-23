# PharmaSite by VinayakAI

**PharmaSite by VinayakAI** is a standalone, multi-tenant pharmacy website and compliance disclosure platform built for Indian retail pharmacies.

Each participating pharmacy operates with isolated data, its own branding, a dedicated public disclosure URL (`/[pharmacySlug]`), and a private administration console (`/admin/*`) from a single codebase.

> **Current Stage:** Phase 3E — Weekly Stock Publication Complete  
> QR generation and Super Admin verification remain scheduled for subsequent phases.

---

## Tech Stack

- **Framework:** Next.js App Router (TypeScript, strict mode)
- **Styling:** Tailwind CSS v4 with centralized design tokens in `src/app/globals.css`
- **Database / Auth / Storage:** Supabase (PostgreSQL 17 with Row Level Security, Supabase Auth, Supabase Storage)
- **Validation:** Zod
- **Deployment Target:** Vercel

---

## Local Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Local Supabase (requires Docker Desktop)

```bash
supabase start
supabase db reset
```

This applies all 3 migrations and loads local-only development seed data from `supabase/seed.sql`.

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in values from `supabase start` (or your staging/production project in deployment):

```bash
cp .env.example .env.local
```

Public variables (safe for browser, RLS-enforced):
- `NEXT_PUBLIC_SITE_URL` — Canonical site origin (e.g., `http://localhost:3000`)
- `NEXT_PUBLIC_SUPABASE_URL` — Local `http://127.0.0.1:54321`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key

Server-only variable (never prefix with `NEXT_PUBLIC_`):
- `SUPABASE_SECRET_KEY` — Trusted server-side scripts only

### 4. Start the Dev Server

```bash
npm run dev
```

Key local routes:
- Product homepage: `http://localhost:3000`
- Public storefront preview: `http://localhost:3000/arogya-medical-lucknow`
- Admin sign-in: `http://localhost:3000/admin`
- Password reset request: `http://localhost:3000/admin/reset-password`
- Protected dashboard: `http://localhost:3000/admin/dashboard`
- Local email inbox (Mailpit, for reset links): `http://127.0.0.1:54324`

---

## Authentication & Admin Onboarding

- **No public self-registration:** Users cannot create accounts or assign themselves pharmacy ownership from the browser.
- **Role hierarchy:** `owner`, `manager`, and `staff`, stored in `public.pharmacy_admins`.
- **Multi-pharmacy support:** One user can hold active memberships across multiple pharmacies and switch between them via the header selector (`selectActivePharmacyAction`, validated server-side against DB memberships).
- **Double-gated authorization:**
  1. `src/lib/supabase/middleware.ts` refreshes sessions, redirects unauthenticated `/admin/*` requests to `/admin`, and fails closed (`503`) in production if Supabase env vars are missing.
  2. `src/lib/auth/admin-guard.ts` independently verifies `supabase.auth.getUser()` and active `pharmacy_admins` membership inside Server Components, future Server Actions, and Route Handlers.
- **Non-enumerating password reset:** `requestPasswordResetAction` returns an identical neutral message whether or not the email exists.

### Local Seed Accounts (`supabase/seed.sql`, password: `LocalDev#2026`)

| Email | Role & Pharmacy |
| --- | --- |
| `owner-a@pharmasite.local` | `owner` — Arogya Medical Store (Lucknow) |
| `dual-owner@pharmasite.local` | `owner` — Arogya Medical Store **and** Navjeevan Chemist (Kanpur) |
| `staff-a@pharmasite.local` | `staff` — Arogya Medical Store |
| `outsider@pharmasite.local` | Authenticated user with **no** pharmacy membership (routes to `/admin/no-access`) |

> These fixtures are strictly for local development and testing. Never reuse them in production.

---

## Verification & Testing

```bash
# Typecheck, lint, and production build
npm run typecheck
npm run lint
npm run build

# Live Phase 3E Weekly Stock Publication test suite
node --env-file=.env.local scripts/test-phase3e-stock-publications.mjs

# Live Phase 3D Medicine Inventory & Batch test suite
node --env-file=.env.local scripts/test-phase3d-inventory.mjs

# Live Phase 3C Pharmacist Management test suite (14 scenarios)
node scripts/test-phase3c-pharmacists.mjs

# Live Phase 3B Drug Licence & Storage test suite (12 scenarios)
node scripts/test-phase3b-licence.mjs

# Live Phase 3A Pharmacy Profile test suite (10 scenarios)
node scripts/test-phase3a-profile.mjs

# Live Phase 2 Auth & Multi-Tenant API test suite (10 scenarios)
node scripts/test-phase2-auth.mjs

# Live PostgreSQL RLS & Storage security test suite (16 scenarios)
docker exec -i supabase_db_Pharma_Site psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/security_hardening_tests.sql

# Local Supabase Security & Performance Advisors
supabase db advisors --local
```

---

## Regulatory & Security Notes

- Designed to support configurable pharmacy disclosure workflows (including requirements reportedly issued by the **Uttar Pradesh FSDA**). Does not encode unverified legal mandates or imply government certification.
- Public visitors have zero direct `SELECT` access to base tables; public pages read strictly from read-only public views (`public_pharmacy_profiles`, `public_pharmacists`, `public_medicines`, `public_stock_publications`).
- Records explicitly distinguish **entered**, **verified**, and **published** states. Client roles cannot self-verify licences or alter `pharmacy_id` after insert.
- Compliance documents live in the private `compliance-documents` bucket; public logos live in `public-branding`.
- Pharmacist photographs live in the dedicated private `pharmacist-photos` bucket (`public = false`, 2 MB max, `image/jpeg`, `image/png`, `image/webp` only).

---

## Pharmacist Photo Storage & Delivery (Phase 3H)

- **Bucket:** `pharmacist-photos` (`public = false`, max 2 MB, JPEG/PNG/WEBP only).
- **Object path convention:** `<pharmacy_id>/<pharmacist_id>/<uuid>.<ext>` (enforced in both server actions and Storage RLS via `private.is_valid_pharmacist_photo_path`).
- **Storage RLS (`supabase/migrations/20261223000009_pharmacist_photos_private_bucket.sql`):**
  - Public `SELECT` (`anon`, `authenticated`): allowed **only** when `storage.objects.name` matches a row in `public.public_pharmacists` (active, published pharmacist in an active, published pharmacy). Zero `anon` privileges on schema `private` are required.
  - Admin `SELECT` (`authenticated`): allowed for active admins of the matching pharmacy (for previewing draft/inactive photos via short-lived 5-minute signed URLs).
  - `INSERT` / `UPDATE` / `DELETE` (`authenticated`): owners/managers of the matching active pharmacy only; write checks validate both pharmacy and pharmacist ownership.
- **Controlled public delivery:** `GET /api/pharmacist-photos/[pharmacistId]` uses a strictly anonymous Supabase client (no session cookies, no service-role key), verifies eligibility via `public.public_pharmacists`, downloads from `pharmacist-photos`, and serves only JPEG/PNG/WEBP with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- **Deactivation / unpublishing:** Retains the private photo object while immediately blocking public delivery and anonymous Storage reads. Reactivation/republication restores access.
- **Backfill status:** Read-only cloud inventory of `qufzxfaaejjvalbzuvkf` confirmed `0` pharmacist records, `0` photo references, and `0` objects in `public-branding` — no backfill required.
- **Orphan cleanup & rollback:** Failed old-object removals during replace/remove record a `PHARMACIST_PHOTO_CLEANUP_FAILED` audit event with `orphaned_path` for follow-up cleanup. Rollback is non-destructive: revert app commits while leaving the additive `pharmacist-photos` bucket intact.
