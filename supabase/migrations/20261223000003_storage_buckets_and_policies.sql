-- =============================================================================
-- PharmaSite by VinayakAI — Storage Buckets & Tenant-Isolated Policies
-- Migration: 20261223000003_storage_buckets_and_policies.sql
--
-- Folder conventions:
--   1. Private bucket: `compliance-documents`
--        <pharmacy_id>/<category>/<filename>
--        Examples:
--          <pharmacy_id>/licences/drug-licence-2026.pdf
--          <pharmacy_id>/pharmacists/reg-cert-001.pdf
--      Never expose private document URLs publicly. Use short-lived signed URLs
--      created server-side after authorization checks.
--
--   2. Public bucket: `public-branding`
--        <pharmacy_id>/logo/<filename>
--      Reserved strictly for non-sensitive public branding assets (logos).
--      Never upload compliance or identity documents here.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Safe UUID extractor for Storage object paths
-- Validates folder name format BEFORE casting to uuid so malformed paths
-- fail closed (return NULL) instead of throwing cast errors.
-- -----------------------------------------------------------------------------
create or replace function private.storage_pharmacy_id(object_name text)
returns uuid
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when (storage.foldername(object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then ((storage.foldername(object_name))[1])::uuid
    else null
  end;
$$;

revoke all on function private.storage_pharmacy_id(text) from public, anon;
grant execute on function private.storage_pharmacy_id(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Buckets
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'compliance-documents',
  'compliance-documents',
  false,
  10485760, -- 10 MB
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'public-branding',
  'public-branding',
  true,
  2097152, -- 2 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 3. Policies: `compliance-documents` (STRICTLY PRIVATE, tenant-isolated)
-- Note: Supabase Storage upsert requires SELECT + INSERT + UPDATE policies.
-- -----------------------------------------------------------------------------
drop policy if exists "Tenant admins can read compliance documents" on storage.objects;
create policy "Tenant admins can read compliance documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'compliance-documents'
    and private.is_pharmacy_admin(private.storage_pharmacy_id(name))
  );

drop policy if exists "Tenant admins can upload compliance documents" on storage.objects;
create policy "Tenant admins can upload compliance documents"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'compliance-documents'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.is_pharmacy_admin(private.storage_pharmacy_id(name))
  );

drop policy if exists "Tenant admins can update compliance documents" on storage.objects;
create policy "Tenant admins can update compliance documents"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'compliance-documents'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.is_pharmacy_admin(private.storage_pharmacy_id(name))
  )
  with check (
    bucket_id = 'compliance-documents'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.is_pharmacy_admin(private.storage_pharmacy_id(name))
  );

drop policy if exists "Tenant owners and managers can delete compliance documents" on storage.objects;
create policy "Tenant owners and managers can delete compliance documents"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'compliance-documents'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Policies: `public-branding` (public read, owner/manager write per tenant)
-- -----------------------------------------------------------------------------
drop policy if exists "Public can read branding assets" on storage.objects;
create policy "Public can read branding assets"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'public-branding');

drop policy if exists "Tenant owners and managers can upload branding assets" on storage.objects;
create policy "Tenant owners and managers can upload branding assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'public-branding'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  );

drop policy if exists "Tenant owners and managers can update branding assets" on storage.objects;
create policy "Tenant owners and managers can update branding assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'public-branding'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  )
  with check (
    bucket_id = 'public-branding'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  );

drop policy if exists "Tenant owners and managers can delete branding assets" on storage.objects;
create policy "Tenant owners and managers can delete branding assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'public-branding'
    and private.is_active_pharmacy(private.storage_pharmacy_id(name))
    and private.has_pharmacy_role(
      private.storage_pharmacy_id(name),
      array['owner', 'manager']::public.pharmacy_admin_role[]
    )
  );
