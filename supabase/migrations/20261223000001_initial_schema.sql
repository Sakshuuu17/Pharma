-- =============================================================================
-- PharmaSite by VinayakAI — Initial Multi-Tenant Schema & RLS Policies
-- Migration: 20261223000001_initial_schema.sql
--
-- Regulatory & Architectural Notes:
-- 1. Designed to support configurable pharmacy disclosure requirements
--    (including requirements reportedly issued by the Uttar Pradesh FSDA).
--    This schema does NOT encode unverified legal mandates or assert government
--    certification. Regulatory fields are configurable via JSONB metadata.
-- 2. Every record explicitly distinguishes three lifecycle states:
--      - Entered   (created_by / entered_at, verification_status = 'unverified')
--      - Verified  (verified_by / verified_at / document_storage_path)
--      - Published (is_published / published_at / published_by)
-- 3. Multi-tenancy: every tenant-scoped table carries `pharmacy_id` FK.
-- 4. Security:
--      - RLS enabled on all tables in `public`.
--      - Authorization helpers live in non-exposed `private` schema.
--      - No self-registration INSERT policy on `pharmacy_admins`; onboarding
--        must be performed via a trusted server-side process.
--      - Deprecated `auth.role()` is avoided; policies specify `TO anon` or
--        `TO authenticated` explicitly.
--      - UPDATE policies specify both `USING` and `WITH CHECK`.
--      - `audit_logs` is append-only (no UPDATE/DELETE policies).
-- =============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- Non-exposed schema for privileged RLS helper functions
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'pharmacy_admin_role') then
    create type public.pharmacy_admin_role as enum ('owner', 'manager', 'staff');
  end if;

  if not exists (select 1 from pg_type where typname = 'verification_status') then
    create type public.verification_status as enum ('unverified', 'pending_review', 'verified', 'rejected');
  end if;

  if not exists (select 1 from pg_type where typname = 'stock_availability_status') then
    create type public.stock_availability_status as enum ('in_stock', 'limited_stock', 'out_of_stock');
  end if;

  if not exists (select 1 from pg_type where typname = 'publication_status') then
    create type public.publication_status as enum ('draft', 'published', 'archived');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Utility Trigger Function: updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Table: pharmacies
-- -----------------------------------------------------------------------------
create table if not exists public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  legal_name text,
  tagline text,
  description text,

  -- Contact & location
  phone text,
  email text,
  address_line1 text,
  address_line2 text,
  city text,
  district text,
  state text not null default 'Uttar Pradesh',
  postal_code text,
  opening_hours jsonb not null default '{}'::jsonb,

  -- Branding (restrained theme customization per pharmacy)
  brand_color_hex text not null default '#174B38',
  logo_storage_path text,

  -- Licence disclosure fields (configurable; not verified by default)
  drug_licence_number text,
  licence_type text,
  licence_issued_at date,
  licence_expires_at date,
  licence_issuing_authority text,
  licence_document_path text,
  licence_verification_status public.verification_status not null default 'unverified',
  licence_verified_at timestamptz,
  licence_verified_by uuid references auth.users(id) on delete set null,
  licence_is_published boolean not null default false,

  -- Configurable regulatory profile (e.g. UP FSDA display settings)
  regulatory_profile jsonb not null default '{}'::jsonb,

  -- Tenant lifecycle & publication gate
  is_active boolean not null default true,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,

  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint pharmacies_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'),
  constraint pharmacies_slug_unique unique (slug),
  constraint pharmacies_brand_color_hex_format check (brand_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  constraint pharmacies_licence_dates_valid check (
    licence_issued_at is null or licence_expires_at is null or licence_expires_at >= licence_issued_at
  ),
  constraint pharmacies_postal_code_format check (postal_code is null or postal_code ~ '^[0-9]{6}$')
);

create index if not exists idx_pharmacies_public_slug
  on public.pharmacies (slug)
  where is_active = true and is_published = true;

create trigger trg_pharmacies_updated_at
  before update on public.pharmacies
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Table: pharmacy_admins
-- Maps Supabase Auth users to pharmacies they are authorized to manage.
-- Onboarding MUST happen via trusted server-side process (no client INSERT).
-- -----------------------------------------------------------------------------
create table if not exists public.pharmacy_admins (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.pharmacy_admin_role not null default 'staff',
  display_name text,
  is_active boolean not null default true,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint pharmacy_admins_unique_member unique (pharmacy_id, user_id)
);

create index if not exists idx_pharmacy_admins_user_active
  on public.pharmacy_admins (user_id, pharmacy_id)
  where is_active = true;

create index if not exists idx_pharmacy_admins_pharmacy_id
  on public.pharmacy_admins (pharmacy_id);

create trigger trg_pharmacy_admins_updated_at
  before update on public.pharmacy_admins
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Private RLS Helper Functions (placed in non-exposed `private` schema)
-- -----------------------------------------------------------------------------
create or replace function private.is_pharmacy_admin(target_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pharmacy_admins pa
    where pa.pharmacy_id = target_pharmacy_id
      and pa.user_id = (select auth.uid())
      and pa.is_active = true
  );
$$;

create or replace function private.has_pharmacy_role(
  target_pharmacy_id uuid,
  allowed_roles public.pharmacy_admin_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pharmacy_admins pa
    where pa.pharmacy_id = target_pharmacy_id
      and pa.user_id = (select auth.uid())
      and pa.is_active = true
      and pa.role = any (allowed_roles)
  );
$$;

revoke all on function private.is_pharmacy_admin(uuid) from public;
grant execute on function private.is_pharmacy_admin(uuid) to authenticated;

revoke all on function private.has_pharmacy_role(uuid, public.pharmacy_admin_role[]) from public;
grant execute on function private.has_pharmacy_role(uuid, public.pharmacy_admin_role[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Table: pharmacists
-- Registered pharmacists associated with a pharmacy.
-- -----------------------------------------------------------------------------
create table if not exists public.pharmacists (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  full_name text not null,
  registration_number text not null,
  qualification text,
  state_council text not null default 'Uttar Pradesh Pharmacy Council',
  registration_valid_until date,
  role_title text,
  duty_hours text,
  is_primary boolean not null default false,

  -- Verification & publication separation
  document_storage_path text,
  verification_status public.verification_status not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint pharmacists_reg_unique_per_pharmacy unique (pharmacy_id, registration_number)
);

create index if not exists idx_pharmacists_pharmacy_id
  on public.pharmacists (pharmacy_id);

create index if not exists idx_pharmacists_public
  on public.pharmacists (pharmacy_id, is_primary desc)
  where is_published = true;

create trigger trg_pharmacists_updated_at
  before update on public.pharmacists
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Table: medicines
-- Pharmacy-scoped medicine catalogue & availability records.
-- -----------------------------------------------------------------------------
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  name text not null,
  generic_name text,
  manufacturer text,
  dosage_form text,
  strength text,
  pack_size text,
  category text,
  sku text,
  schedule_tag text,
  availability_status public.stock_availability_status not null default 'in_stock',
  quantity_note text,
  mrp_inr numeric(10, 2),
  last_restocked_at timestamptz,

  -- Verification & publication separation
  verification_status public.verification_status not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint medicines_mrp_non_negative check (mrp_inr is null or mrp_inr >= 0)
);

create index if not exists idx_medicines_pharmacy_id
  on public.medicines (pharmacy_id);

create index if not exists idx_medicines_public_lookup
  on public.medicines (pharmacy_id, name)
  where is_published = true;

create unique index if not exists idx_medicines_pharmacy_sku
  on public.medicines (pharmacy_id, sku)
  where sku is not null;

create trigger trg_medicines_updated_at
  before update on public.medicines
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Table: stock_publications
-- Explicit, timestamped snapshots of stock information approved for publication.
-- -----------------------------------------------------------------------------
create table if not exists public.stock_publications (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  title text not null,
  summary text,
  status public.publication_status not null default 'draft',
  item_count integer not null default 0,
  snapshot_data jsonb not null default '[]'::jsonb,
  disclosure_metadata jsonb not null default '{}'::jsonb,
  effective_from timestamptz not null default timezone('utc', now()),
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint stock_publications_item_count_non_negative check (item_count >= 0),
  constraint stock_publications_published_timestamp check (
    status <> 'published' or published_at is not null
  )
);

create index if not exists idx_stock_publications_pharmacy_id
  on public.stock_publications (pharmacy_id, created_at desc);

create index if not exists idx_stock_publications_public
  on public.stock_publications (pharmacy_id, published_at desc)
  where status = 'published';

create trigger trg_stock_publications_updated_at
  before update on public.stock_publications
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Table: audit_logs
-- Append-only record of administrative actions per pharmacy.
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_pharmacy_created
  on public.audit_logs (pharmacy_id, created_at desc);

create index if not exists idx_audit_logs_actor
  on public.audit_logs (actor_user_id)
  where actor_user_id is not null;

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- -----------------------------------------------------------------------------
alter table public.pharmacies enable row level security;
alter table public.pharmacy_admins enable row level security;
alter table public.pharmacists enable row level security;
alter table public.medicines enable row level security;
alter table public.stock_publications enable row level security;
alter table public.audit_logs enable row level security;

-- PHARMACIES policies
create policy "Public can read active published pharmacies"
  on public.pharmacies for select
  to anon, authenticated
  using (is_active = true and is_published = true);

create policy "Admins can read assigned pharmacies"
  on public.pharmacies for select
  to authenticated
  using (private.is_pharmacy_admin(id));

create policy "Owners and managers can update assigned pharmacy"
  on public.pharmacies for update
  to authenticated
  using (private.has_pharmacy_role(id, array['owner', 'manager']::public.pharmacy_admin_role[]))
  with check (private.has_pharmacy_role(id, array['owner', 'manager']::public.pharmacy_admin_role[]));

-- PHARMACY_ADMINS policies
-- Note: NO INSERT/DELETE policy for client roles. Onboarding is trusted server-side only.
create policy "Users can read own memberships"
  on public.pharmacy_admins for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Owners can read team memberships for their pharmacy"
  on public.pharmacy_admins for select
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner']::public.pharmacy_admin_role[]));

-- PHARMACISTS policies
create policy "Public can read published pharmacists of active pharmacies"
  on public.pharmacists for select
  to anon, authenticated
  using (
    is_published = true
    and exists (
      select 1 from public.pharmacies p
      where p.id = pharmacists.pharmacy_id
        and p.is_active = true
        and p.is_published = true
    )
  );

create policy "Admins can read all pharmacists of assigned pharmacy"
  on public.pharmacists for select
  to authenticated
  using (private.is_pharmacy_admin(pharmacy_id));

create policy "Owners and managers can insert pharmacists"
  on public.pharmacists for insert
  to authenticated
  with check (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

create policy "Owners and managers can update pharmacists"
  on public.pharmacists for update
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]))
  with check (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

create policy "Owners can delete pharmacists"
  on public.pharmacists for delete
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner']::public.pharmacy_admin_role[]));

-- MEDICINES policies
create policy "Public can read published medicines of active pharmacies"
  on public.medicines for select
  to anon, authenticated
  using (
    is_published = true
    and exists (
      select 1 from public.pharmacies p
      where p.id = medicines.pharmacy_id
        and p.is_active = true
        and p.is_published = true
    )
  );

create policy "Admins can read all medicines of assigned pharmacy"
  on public.medicines for select
  to authenticated
  using (private.is_pharmacy_admin(pharmacy_id));

create policy "Admins can insert medicines"
  on public.medicines for insert
  to authenticated
  with check (private.is_pharmacy_admin(pharmacy_id));

create policy "Admins can update medicines"
  on public.medicines for update
  to authenticated
  using (private.is_pharmacy_admin(pharmacy_id))
  with check (private.is_pharmacy_admin(pharmacy_id));

create policy "Owners and managers can delete medicines"
  on public.medicines for delete
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

-- STOCK_PUBLICATIONS policies
create policy "Public can read published stock updates of active pharmacies"
  on public.stock_publications for select
  to anon, authenticated
  using (
    status = 'published'
    and exists (
      select 1 from public.pharmacies p
      where p.id = stock_publications.pharmacy_id
        and p.is_active = true
        and p.is_published = true
    )
  );

create policy "Admins can read all stock publications of assigned pharmacy"
  on public.stock_publications for select
  to authenticated
  using (private.is_pharmacy_admin(pharmacy_id));

create policy "Owners and managers can insert stock publications"
  on public.stock_publications for insert
  to authenticated
  with check (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

create policy "Owners and managers can update stock publications"
  on public.stock_publications for update
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]))
  with check (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

-- AUDIT_LOGS policies (append-only)
create policy "Owners and managers can read audit logs for assigned pharmacy"
  on public.audit_logs for select
  to authenticated
  using (private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]));

create policy "Admins can append audit logs for assigned pharmacy"
  on public.audit_logs for insert
  to authenticated
  with check (
    private.is_pharmacy_admin(pharmacy_id)
    and (select auth.uid()) = actor_user_id
  );

-- -----------------------------------------------------------------------------
-- Public-Safe View (security_invoker = true)
-- Exposes only fields approved for public storefront display.
-- -----------------------------------------------------------------------------
create or replace view public.public_pharmacy_profiles
with (security_invoker = true) as
select
  id,
  slug,
  name,
  legal_name,
  tagline,
  description,
  phone,
  email,
  address_line1,
  address_line2,
  city,
  district,
  state,
  postal_code,
  opening_hours,
  brand_color_hex,
  logo_storage_path,
  case when licence_is_published then drug_licence_number else null end as drug_licence_number,
  case when licence_is_published then licence_type else null end as licence_type,
  case when licence_is_published then licence_issued_at else null end as licence_issued_at,
  case when licence_is_published then licence_expires_at else null end as licence_expires_at,
  case when licence_is_published then licence_issuing_authority else null end as licence_issuing_authority,
  case when licence_is_published then licence_verification_status else null end as licence_verification_status,
  case when licence_is_published then licence_verified_at else null end as licence_verified_at,
  regulatory_profile,
  published_at
from public.pharmacies
where is_active = true and is_published = true;

-- -----------------------------------------------------------------------------
-- Storage Bucket Guidance (execute manually or via Supabase Storage migration)
-- -----------------------------------------------------------------------------
-- insert into storage.buckets (id, name, public)
-- values ('compliance-documents', 'compliance-documents', false)
-- on conflict (id) do nothing;
--
-- Object path convention: <pharmacy_id>/<category>/<filename>
-- Remember: Storage upsert requires INSERT + SELECT + UPDATE policies.
