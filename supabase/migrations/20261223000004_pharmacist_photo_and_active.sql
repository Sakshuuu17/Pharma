-- =============================================================================
-- PharmaSite by VinayakAI — Phase 3C: Pharmacist Photograph & Active Status
-- Migration: 20261223000004_pharmacist_photo_and_active.sql
--
-- Minimal additive migration:
--   1. Adds `photo_storage_path` (public branding bucket object path) and
--      `is_active` (soft deactivation preserving audit history).
--   2. Updates `public.public_pharmacists` so deactivated pharmacists are
--      hidden publicly and approved photographs are exposed.
--   3. Adds atomic `SECURITY INVOKER` function `public.set_primary_pharmacist`
--      so changing the primary pharmacist is race-safe under the caller's own
--      RLS policies and preserves `idx_pharmacists_one_primary_per_pharmacy`.
-- =============================================================================

alter table public.pharmacists
  add column if not exists photo_storage_path text,
  add column if not exists is_active boolean not null default true;

-- Update public-safe view (still excludes document_storage_path, verified_by,
-- published_by, created_by, and any inactive or unpublished records).
drop view if exists public.public_pharmacists;

create view public.public_pharmacists as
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
  ph.photo_storage_path,
  ph.verification_status,
  ph.verified_at,
  ph.published_at
from public.pharmacists ph
join public.pharmacies p on p.id = ph.pharmacy_id
where ph.is_published = true
  and ph.is_active = true
  and p.is_active = true
  and p.is_published = true;

revoke all on public.public_pharmacists from public;
grant select on public.public_pharmacists to anon, authenticated;

-- Atomic primary pharmacist assignment (SECURITY INVOKER -> respects RLS!)
create or replace function public.set_primary_pharmacist(
  target_pharmacy_id uuid,
  target_pharmacist_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_found uuid;
begin
  -- Confirm target exists, belongs to target pharmacy, and is active.
  select id into v_found
  from public.pharmacists
  where id = target_pharmacist_id
    and pharmacy_id = target_pharmacy_id
    and is_active = true
  for update;

  if v_found is null then
    raise exception 'Active pharmacist not found in this pharmacy';
  end if;

  -- Lock any existing primary row for this pharmacy and clear it atomically.
  update public.pharmacists
  set is_primary = false
  where pharmacy_id = target_pharmacy_id
    and is_primary = true
    and id <> target_pharmacist_id;

  update public.pharmacists
  set is_primary = true
  where id = target_pharmacist_id
    and pharmacy_id = target_pharmacy_id;
end;
$$;

revoke all on function public.set_primary_pharmacist(uuid, uuid) from public, anon;
grant execute on function public.set_primary_pharmacist(uuid, uuid) to authenticated;
