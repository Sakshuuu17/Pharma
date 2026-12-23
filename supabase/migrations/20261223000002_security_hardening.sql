-- =============================================================================
-- PharmaSite by VinayakAI — Phase 1B Security Hardening Migration
-- Migration: 20261223000002_security_hardening.sql
--
-- Addresses Phase 1 Audit Findings #1, #2, #5, #6, and #8:
--   1. Revoke anonymous direct SELECT access on all base tables so sensitive
--      columns (unpublished licence fields, document paths, internal UUIDs)
--      cannot bypass public view masking.
--   2. Expose public read access strictly through public-safe views with
--      explicit WHERE predicates and zero internal/sensitive columns.
--      Note on security_invoker:
--        In PostgreSQL, a `security_invoker = true` view checks the caller's
--        privileges on the underlying base table. If `anon` is revoked from
--        `public.pharmacies`, a `security_invoker` view fails for `anon`.
--        Therefore, these 4 read-only `anon`-facing views intentionally run
--        with view-owner privileges (default `security_invoker = false`),
--        contain strict WHERE filters, mask unpublished licence fields, omit
--        all internal columns, and expose read-only SELECT only.
--   3. Guard privileged fields (verification_status, verified_at, verified_by,
--      pharmacies.is_active, pharmacies.slug, created_by) via BEFORE INSERT /
--      UPDATE triggers so client roles cannot self-verify or tamper with
--      provenance metadata.
--   4. Explicitly restrict `medicines.is_published` changes to `owner` and
--      `manager` roles (`staff` cannot publish medicines).
--   5. Make `pharmacy_id` immutable after insert on all tenant child tables.
--   6. Prevent ordinary updates on suspended pharmacies (`is_active = false`).
--   7. Add partial unique index guaranteeing at most one primary pharmacist per
--      pharmacy.
--   8. Harden `private` schema/helper permissions (`REVOKE ... FROM anon`,
--      explicit `auth.uid() is not null` guard) and make `audit_logs`
--      immutably append-only.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Harden `private` schema & helper functions
-- -----------------------------------------------------------------------------
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_pharmacy_admin(target_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and target_pharmacy_id is not null
    and exists (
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
  select (select auth.uid()) is not null
    and target_pharmacy_id is not null
    and exists (
      select 1
      from public.pharmacy_admins pa
      where pa.pharmacy_id = target_pharmacy_id
        and pa.user_id = (select auth.uid())
        and pa.is_active = true
        and pa.role = any (allowed_roles)
    );
$$;

create or replace function private.is_active_pharmacy(target_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_pharmacy_id is not null
    and exists (
      select 1
      from public.pharmacies p
      where p.id = target_pharmacy_id
        and p.is_active = true
    );
$$;

revoke all on function private.is_pharmacy_admin(uuid) from public, anon;
grant execute on function private.is_pharmacy_admin(uuid) to authenticated;

revoke all on function private.has_pharmacy_role(uuid, public.pharmacy_admin_role[]) from public, anon;
grant execute on function private.has_pharmacy_role(uuid, public.pharmacy_admin_role[]) to authenticated;

revoke all on function private.is_active_pharmacy(uuid) from public, anon;
grant execute on function private.is_active_pharmacy(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Partial unique index: at most one primary pharmacist per pharmacy
-- -----------------------------------------------------------------------------
create unique index if not exists idx_pharmacists_one_primary_per_pharmacy
  on public.pharmacists (pharmacy_id)
  where is_primary = true;

-- -----------------------------------------------------------------------------
-- 3. Restrict direct anonymous access to base tables
-- -----------------------------------------------------------------------------
revoke all on table public.pharmacies from anon;
revoke all on table public.pharmacy_admins from anon;
revoke all on table public.pharmacists from anon;
revoke all on table public.medicines from anon;
revoke all on table public.stock_publications from anon;
revoke all on table public.audit_logs from anon;

-- Remove destructive privileges from client roles on sensitive tables
revoke delete, truncate on table public.pharmacies from authenticated;
revoke insert, update, delete, truncate on table public.pharmacy_admins from authenticated;
revoke update, delete, truncate on table public.audit_logs from authenticated;
revoke truncate on table public.pharmacists, public.medicines, public.stock_publications from authenticated;

-- Drop overly broad `anon` SELECT policies on base tables
drop policy if exists "Public can read active published pharmacies" on public.pharmacies;
drop policy if exists "Public can read published pharmacists of active pharmacies" on public.pharmacists;
drop policy if exists "Public can read published medicines of active pharmacies" on public.medicines;
drop policy if exists "Public can read published stock updates of active pharmacies" on public.stock_publications;

-- -----------------------------------------------------------------------------
-- 4. Public-safe read-only views (zero internal/document/audit columns)
-- -----------------------------------------------------------------------------
drop view if exists public.public_pharmacy_profiles;

create view public.public_pharmacy_profiles as
select
  p.id,
  p.slug,
  p.name,
  p.legal_name,
  p.tagline,
  p.description,
  p.phone,
  p.email,
  p.address_line1,
  p.address_line2,
  p.city,
  p.district,
  p.state,
  p.postal_code,
  p.opening_hours,
  p.brand_color_hex,
  p.logo_storage_path,
  case when p.licence_is_published then p.drug_licence_number else null end as drug_licence_number,
  case when p.licence_is_published then p.licence_type else null end as licence_type,
  case when p.licence_is_published then p.licence_issued_at else null end as licence_issued_at,
  case when p.licence_is_published then p.licence_expires_at else null end as licence_expires_at,
  case when p.licence_is_published then p.licence_issuing_authority else null end as licence_issuing_authority,
  case when p.licence_is_published then p.licence_verification_status else null end as licence_verification_status,
  case when p.licence_is_published then p.licence_verified_at else null end as licence_verified_at,
  p.regulatory_profile,
  p.published_at
from public.pharmacies p
where p.is_active = true
  and p.is_published = true;

create or replace view public.public_pharmacists as
select
  ph.id,
  ph.pharmacy_id,
  ph.full_name,
  ph.registration_number,
  ph.qualification,
  ph.state_council,
  ph.registration_valid_until,
  ph.role_title,
  ph.duty_hours,
  ph.is_primary,
  ph.verification_status,
  ph.verified_at,
  ph.published_at
from public.pharmacists ph
join public.pharmacies p on p.id = ph.pharmacy_id
where ph.is_published = true
  and p.is_active = true
  and p.is_published = true;

create or replace view public.public_medicines as
select
  m.id,
  m.pharmacy_id,
  m.name,
  m.generic_name,
  m.manufacturer,
  m.dosage_form,
  m.strength,
  m.pack_size,
  m.category,
  m.schedule_tag,
  m.availability_status,
  m.quantity_note,
  m.mrp_inr,
  m.last_restocked_at,
  m.verification_status,
  m.published_at
from public.medicines m
join public.pharmacies p on p.id = m.pharmacy_id
where m.is_published = true
  and p.is_active = true
  and p.is_published = true;

create or replace view public.public_stock_publications as
select
  sp.id,
  sp.pharmacy_id,
  sp.title,
  sp.summary,
  sp.item_count,
  sp.snapshot_data,
  sp.disclosure_metadata,
  sp.effective_from,
  sp.published_at
from public.stock_publications sp
join public.pharmacies p on p.id = sp.pharmacy_id
where sp.status = 'published'
  and p.is_active = true
  and p.is_published = true;

revoke all on public.public_pharmacy_profiles from public;
grant select on public.public_pharmacy_profiles to anon, authenticated;

revoke all on public.public_pharmacists from public;
grant select on public.public_pharmacists to anon, authenticated;

revoke all on public.public_medicines from public;
grant select on public.public_medicines to anon, authenticated;

revoke all on public.public_stock_publications from public;
grant select on public.public_stock_publications to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Tighten RLS policies for suspended pharmacies & staff publish rules
-- -----------------------------------------------------------------------------
drop policy if exists "Owners and managers can update assigned pharmacy" on public.pharmacies;
create policy "Owners and managers can update active assigned pharmacy"
  on public.pharmacies for update
  to authenticated
  using (
    is_active = true
    and private.has_pharmacy_role(id, array['owner', 'manager']::public.pharmacy_admin_role[])
  )
  with check (
    is_active = true
    and private.has_pharmacy_role(id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

drop policy if exists "Owners and managers can insert pharmacists" on public.pharmacists;
create policy "Owners and managers can insert pharmacists"
  on public.pharmacists for insert
  to authenticated
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

drop policy if exists "Owners and managers can update pharmacists" on public.pharmacists;
create policy "Owners and managers can update pharmacists"
  on public.pharmacists for update
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  )
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

drop policy if exists "Owners can delete pharmacists" on public.pharmacists;
create policy "Owners can delete pharmacists"
  on public.pharmacists for delete
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner']::public.pharmacy_admin_role[])
  );

drop policy if exists "Admins can insert medicines" on public.medicines;
create policy "Admins can insert medicines"
  on public.medicines for insert
  to authenticated
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  );

drop policy if exists "Admins can update medicines" on public.medicines;
create policy "Admins can update medicines"
  on public.medicines for update
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  )
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  );

drop policy if exists "Owners and managers can delete medicines" on public.medicines;
create policy "Owners and managers can delete medicines"
  on public.medicines for delete
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

drop policy if exists "Owners and managers can insert stock publications" on public.stock_publications;
create policy "Owners and managers can insert stock publications"
  on public.stock_publications for insert
  to authenticated
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

drop policy if exists "Owners and managers can update stock publications" on public.stock_publications;
create policy "Owners and managers can update stock publications"
  on public.stock_publications for update
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  )
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );

-- -----------------------------------------------------------------------------
-- 6. Immutable tenant ownership trigger (`pharmacy_id`)
-- -----------------------------------------------------------------------------
create or replace function private.prevent_pharmacy_id_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.pharmacy_id is distinct from old.pharmacy_id then
    raise exception 'pharmacy_id cannot be changed after record creation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pharmacy_admins_immutable_tenant on public.pharmacy_admins;
create trigger trg_pharmacy_admins_immutable_tenant
  before update on public.pharmacy_admins
  for each row execute function private.prevent_pharmacy_id_change();

drop trigger if exists trg_pharmacists_immutable_tenant on public.pharmacists;
create trigger trg_pharmacists_immutable_tenant
  before update on public.pharmacists
  for each row execute function private.prevent_pharmacy_id_change();

drop trigger if exists trg_medicines_immutable_tenant on public.medicines;
create trigger trg_medicines_immutable_tenant
  before update on public.medicines
  for each row execute function private.prevent_pharmacy_id_change();

drop trigger if exists trg_stock_publications_immutable_tenant on public.stock_publications;
create trigger trg_stock_publications_immutable_tenant
  before update on public.stock_publications
  for each row execute function private.prevent_pharmacy_id_change();

drop trigger if exists trg_audit_logs_immutable_tenant on public.audit_logs;
create trigger trg_audit_logs_immutable_tenant
  before update on public.audit_logs
  for each row execute function private.prevent_pharmacy_id_change();

-- -----------------------------------------------------------------------------
-- 7. Guard triggers protecting verification, lifecycle & provenance fields
-- -----------------------------------------------------------------------------
-- Helper check: true only when invoked by an end-user Data API role.
create or replace function private.is_client_role()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select current_user in ('anon', 'authenticated');
$$;

revoke all on function private.is_client_role() from public;
grant execute on function private.is_client_role() to authenticated, anon;

-- PHARMACIES privileged field guard
create or replace function private.guard_pharmacies_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_client_role() then
    if tg_op = 'UPDATE' then
      if new.id is distinct from old.id then
        raise exception 'id cannot be modified';
      end if;
      if new.slug is distinct from old.slug then
        raise exception 'slug cannot be modified by pharmacy administrators';
      end if;
      if new.is_active is distinct from old.is_active then
        raise exception 'is_active cannot be modified by pharmacy administrators';
      end if;
      if new.licence_verification_status is distinct from old.licence_verification_status
         and new.licence_verification_status not in ('unverified', 'pending_review') then
        raise exception 'licence_verification_status cannot be set to % by client roles', new.licence_verification_status;
      end if;
      if new.licence_verified_at is distinct from old.licence_verified_at
         or new.licence_verified_by is distinct from old.licence_verified_by then
        raise exception 'licence verification metadata can only be modified by a trusted verifier';
      end if;
      if new.is_published = true and old.is_published = false then
        new.published_at := coalesce(new.published_at, timezone('utc', now()));
        new.published_by := (select auth.uid());
      elsif new.published_by is distinct from old.published_by then
        raise exception 'published_by cannot be forged';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pharmacies_guard_privileged on public.pharmacies;
create trigger trg_pharmacies_guard_privileged
  before insert or update on public.pharmacies
  for each row execute function private.guard_pharmacies_privileged_fields();

-- PHARMACISTS privileged field guard
create or replace function private.guard_pharmacists_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_client_role() then
    if tg_op = 'INSERT' then
      if new.verification_status not in ('unverified', 'pending_review') then
        raise exception 'verification_status cannot be set to % on insert by client roles', new.verification_status;
      end if;
      new.verified_at := null;
      new.verified_by := null;
      new.created_by := (select auth.uid());
      if new.is_published = true then
        new.published_at := timezone('utc', now());
        new.published_by := (select auth.uid());
      end if;
    elsif tg_op = 'UPDATE' then
      if new.created_by is distinct from old.created_by then
        raise exception 'created_by cannot be modified';
      end if;
      if new.verification_status is distinct from old.verification_status
         and new.verification_status not in ('unverified', 'pending_review') then
        raise exception 'verification_status cannot be set to % by client roles', new.verification_status;
      end if;
      if new.verified_at is distinct from old.verified_at
         or new.verified_by is distinct from old.verified_by then
        raise exception 'verification metadata can only be modified by a trusted verifier';
      end if;
      if new.is_published = true and old.is_published = false then
        new.published_at := timezone('utc', now());
        new.published_by := (select auth.uid());
      elsif new.published_by is distinct from old.published_by then
        raise exception 'published_by cannot be forged';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pharmacists_guard_privileged on public.pharmacists;
create trigger trg_pharmacists_guard_privileged
  before insert or update on public.pharmacists
  for each row execute function private.guard_pharmacists_privileged_fields();

-- MEDICINES privileged field guard
-- DECISION: `staff` role may manage draft/internal medicine records, but ONLY
-- `owner` and `manager` roles may publish or unpublish medicines publicly.
create or replace function private.guard_medicines_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_client_role() then
    if tg_op = 'INSERT' then
      if new.verification_status not in ('unverified', 'pending_review') then
        raise exception 'verification_status cannot be set to % on insert by client roles', new.verification_status;
      end if;
      new.verified_at := null;
      new.verified_by := null;
      new.created_by := (select auth.uid());
      if new.is_published = true then
        if not private.has_pharmacy_role(new.pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]) then
          raise exception 'only owners and managers may publish medicines';
        end if;
        new.published_at := timezone('utc', now());
        new.published_by := (select auth.uid());
      end if;
    elsif tg_op = 'UPDATE' then
      if new.created_by is distinct from old.created_by then
        raise exception 'created_by cannot be modified';
      end if;
      if new.verification_status is distinct from old.verification_status
         and new.verification_status not in ('unverified', 'pending_review') then
        raise exception 'verification_status cannot be set to % by client roles', new.verification_status;
      end if;
      if new.verified_at is distinct from old.verified_at
         or new.verified_by is distinct from old.verified_by then
        raise exception 'verification metadata can only be modified by a trusted verifier';
      end if;
      if new.is_published is distinct from old.is_published then
        if not private.has_pharmacy_role(new.pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[]) then
          raise exception 'only owners and managers may change medicine publication state';
        end if;
        if new.is_published = true then
          new.published_at := timezone('utc', now());
          new.published_by := (select auth.uid());
        end if;
      elsif new.published_by is distinct from old.published_by then
        raise exception 'published_by cannot be forged';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_medicines_guard_privileged on public.medicines;
create trigger trg_medicines_guard_privileged
  before insert or update on public.medicines
  for each row execute function private.guard_medicines_privileged_fields();

-- STOCK_PUBLICATIONS provenance guard
create or replace function private.guard_stock_publications_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_client_role() then
    if tg_op = 'INSERT' then
      new.created_by := (select auth.uid());
      if new.status = 'published' then
        new.published_at := coalesce(new.published_at, timezone('utc', now()));
        new.published_by := (select auth.uid());
      end if;
    elsif tg_op = 'UPDATE' then
      if new.created_by is distinct from old.created_by then
        raise exception 'created_by cannot be modified';
      end if;
      if new.status = 'published' and old.status <> 'published' then
        new.published_at := coalesce(new.published_at, timezone('utc', now()));
        new.published_by := (select auth.uid());
      elsif new.published_by is distinct from old.published_by then
        raise exception 'published_by cannot be forged';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_stock_publications_guard on public.stock_publications;
create trigger trg_stock_publications_guard
  before insert or update on public.stock_publications
  for each row execute function private.guard_stock_publications_fields();

-- AUDIT_LOGS immutability defense-in-depth trigger
create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only and cannot be updated or deleted';
end;
$$;

drop trigger if exists trg_audit_logs_no_update on public.audit_logs;
create trigger trg_audit_logs_no_update
  before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_log_mutation();
