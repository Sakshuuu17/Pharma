-- =============================================================================
-- PharmaSite by VinayakAI — Platform Super Admin Foundation
-- Migration: 20261223000008_platform_super_admins.sql
--
-- Security Model:
--   - Completely separate from pharmacy-level roles (`public.pharmacy_admins`).
--   - Identified exclusively by Supabase Auth user UUID (`auth.users.id`).
--   - Zero client-side INSERT, UPDATE, DELETE, or TRUNCATE privileges.
--   - Authenticated users can only SELECT their own active row (never list
--     other platform admins or escalate privileges).
--   - Provisioning must be performed via trusted SQL Editor / server process.
--   - Note: `GRANT USAGE ON SCHEMA private TO service_role;` is intentionally
--     excluded from this migration pending separate review.
-- =============================================================================

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  granted_at timestamptz not null default timezone('utc', now()),
  notes text
);

alter table public.platform_admins enable row level security;

-- Least-privilege table grants
revoke all on table public.platform_admins from anon;
revoke insert, update, delete, truncate on table public.platform_admins from authenticated;

-- Authenticated users may only check their own active Super Admin record
drop policy if exists "Users can read own active platform admin status" on public.platform_admins;
create policy "Users can read own active platform admin status"
  on public.platform_admins for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and is_active = true
  );

-- Helper function in non-exposed `private` schema
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.platform_admins pa
      where pa.user_id = (select auth.uid())
        and pa.is_active = true
    );
$$;

revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;
