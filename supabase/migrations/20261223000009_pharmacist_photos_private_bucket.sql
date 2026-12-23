-- =============================================================================
-- PharmaSite by VinayakAI — Phase 3H: Private Pharmacist Photos Bucket
-- Migration: 20261223000009_pharmacist_photos_private_bucket.sql
--
-- Security architecture:
--   - Dedicated private bucket: `pharmacist-photos` (public = false)
--   - Max file size: 2 MB (2097152 bytes)
--   - Allowed MIME types: image/jpeg, image/png, image/webp (no SVG/PDF)
--   - Object path convention:
--       <pharmacy_id>/<pharmacist_id>/<uuid>.<ext>
--   - `public-branding` remains strictly for public branding assets.
--   - `compliance-documents` remains unchanged and strictly private.
--   - `anon` retains ZERO privileges on schema `private`. Public SELECT policy
--     uses `public.public_pharmacists` directly (already enforcing active +
--     published pharmacist AND active + published pharmacy).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper: extract pharmacist UUID from segment [2] safely
-- -----------------------------------------------------------------------------
create or replace function private.storage_pharmacist_id(object_name text)
returns uuid
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when (storage.foldername(object_name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then ((storage.foldername(object_name))[2])::uuid
    else null
  end;
$$;

revoke all on function private.storage_pharmacist_id(text) from public, anon;
grant execute on function private.storage_pharmacist_id(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Helper: strict path format check (<uuid>/<uuid>/<uuid>.(jpg|jpeg|png|webp))
-- -----------------------------------------------------------------------------
create or replace function private.is_valid_pharmacist_photo_path(object_name text)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(
    object_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$',
    false
  );
$$;

revoke all on function private.is_valid_pharmacist_photo_path(text) from public, anon;
grant execute on function private.is_valid_pharmacist_photo_path(text) to authenticated;

-- Clean up any earlier helper from iterative local draft
drop policy if exists "Public can read eligible pharmacist photos" on storage.objects;
drop policy if exists "Tenant admins can read pharmacist photos" on storage.objects;
drop function if exists private.is_public_pharmacist_photo(text);

-- -----------------------------------------------------------------------------
-- 3. Provision private `pharmacist-photos` bucket
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pharmacist-photos',
  'pharmacist-photos',
  false,
  2097152, -- 2 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 4. Storage RLS policies strictly scoped to `pharmacist-photos`
-- -----------------------------------------------------------------------------
-- Public SELECT: NO schema `private` reference, NO SECURITY DEFINER needed.
create policy "Public can read eligible pharmacist photos"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'pharmacist-photos'
    and exists (
      select 1
      from public.public_pharmacists ph
      where ph.photo_storage_path = storage.objects.name
    )
  );

-- Authenticated admin SELECT: allows previewing draft/inactive photos of own pharmacy.
create policy "Tenant admins can read pharmacist photos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'pharmacist-photos'
    and private.is_pharmacy_admin(private.storage_pharmacy_id(name))
  );

drop policy if exists "Tenant owners and managers can upload pharmacist photos" on storage.objects;
create policy "Tenant owners and managers can upload pharmacist photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'pharmacist-photos'
    and private.is_valid_pharmacist_photo_path(name)
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
    and exists (
      select 1
      from public.pharmacists ph
      where ph.id = private.storage_pharmacist_id(name)
        and ph.pharmacy_id = private.storage_pharmacy_id(name)
    )
  );

drop policy if exists "Tenant owners and managers can update pharmacist photos" on storage.objects;
create policy "Tenant owners and managers can update pharmacist photos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'pharmacist-photos'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  )
  with check (
    bucket_id = 'pharmacist-photos'
    and private.is_valid_pharmacist_photo_path(name)
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
    and exists (
      select 1
      from public.pharmacists ph
      where ph.id = private.storage_pharmacist_id(name)
        and ph.pharmacy_id = private.storage_pharmacy_id(name)
    )
  );

drop policy if exists "Tenant owners and managers can delete pharmacist photos" on storage.objects;
create policy "Tenant owners and managers can delete pharmacist photos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'pharmacist-photos'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  );
