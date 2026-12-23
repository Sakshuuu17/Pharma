-- =============================================================================
-- PharmaSite by VinayakAI — Phase 3D: Medicine Inventory & Batch Tracking
-- Migration: 20261223000005_inventory_and_batches.sql
--
-- Architecture Decision:
--   A single quantity column on `medicines` cannot accurately represent stock
--   across multiple batches with different expiry dates. Therefore, this
--   migration adds:
--     1. Additive metadata columns on `public.medicines` (`description`,
--        `reorder_threshold`, `is_active`).
--     2. A tenant-scoped `public.medicine_batches` table with non-negative
--        integer quantities, optional expiry dates, soft deactivation, and
--        strict cross-tenant integrity verification.
--   Live inventory quantities and batch records are NEVER exposed through
--   public-safe views (`public.public_medicines` excludes them and filters
--   out deactivated medicines).
-- =============================================================================

-- 1. Additive columns on `public.medicines`
alter table public.medicines
  add column if not exists description text,
  add column if not exists reorder_threshold integer,
  add column if not exists is_active boolean not null default true;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'medicines_reorder_threshold_non_negative'
  ) then
    alter table public.medicines
      add constraint medicines_reorder_threshold_non_negative
      check (reorder_threshold is null or reorder_threshold >= 0);
  end if;
end $$;

create index if not exists idx_medicines_active_pharmacy
  on public.medicines (pharmacy_id, is_active, name);

-- 2. Update `public.public_medicines` to hide deactivated medicines and keep
--    all internal inventory quantities & batch data strictly private.
drop view if exists public.public_medicines;

create view public.public_medicines as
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
  and m.is_active = true
  and p.is_active = true
  and p.is_published = true;

revoke all on public.public_medicines from public;
grant select on public.public_medicines to anon, authenticated;

-- 3. Create `public.medicine_batches` for accurate batch & expiry tracking
create table if not exists public.medicine_batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  batch_number text not null,
  expiry_date date,
  quantity integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint medicine_batches_quantity_non_negative check (quantity >= 0),
  constraint medicine_batches_batch_number_non_empty check (length(trim(batch_number)) > 0),
  constraint medicine_batches_unique_per_medicine unique (pharmacy_id, medicine_id, batch_number)
);

create index if not exists idx_medicine_batches_pharmacy_medicine
  on public.medicine_batches (pharmacy_id, medicine_id)
  where is_active = true;

create index if not exists idx_medicine_batches_expiry
  on public.medicine_batches (pharmacy_id, expiry_date)
  where is_active = true and expiry_date is not null;

create trigger trg_medicine_batches_updated_at
  before update on public.medicine_batches
  for each row execute function public.set_updated_at();

create trigger trg_medicine_batches_immutable_tenant
  before update on public.medicine_batches
  for each row execute function private.prevent_pharmacy_id_change();

-- Ensure batch's pharmacy_id matches parent medicine's pharmacy_id and guard created_by
create or replace function private.guard_medicine_batches()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_med_pharmacy_id uuid;
begin
  select pharmacy_id into v_med_pharmacy_id
  from public.medicines
  where id = new.medicine_id;

  if v_med_pharmacy_id is null or v_med_pharmacy_id <> new.pharmacy_id then
    raise exception 'medicine_id does not belong to the specified pharmacy_id';
  end if;

  if private.is_client_role() then
    if tg_op = 'INSERT' then
      new.created_by := (select auth.uid());
    elsif tg_op = 'UPDATE' then
      if new.medicine_id is distinct from old.medicine_id then
        raise exception 'medicine_id cannot be changed after batch creation';
      end if;
      if new.created_by is distinct from old.created_by then
        raise exception 'created_by cannot be modified';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_medicine_batches_guard on public.medicine_batches;
create trigger trg_medicine_batches_guard
  before insert or update on public.medicine_batches
  for each row execute function private.guard_medicine_batches();

-- 4. RLS & Grants on `public.medicine_batches`
alter table public.medicine_batches enable row level security;

revoke all on table public.medicine_batches from anon;
revoke truncate on table public.medicine_batches from authenticated;

create policy "Admins can read batches of assigned pharmacy"
  on public.medicine_batches for select
  to authenticated
  using (private.is_pharmacy_admin(pharmacy_id));

create policy "Admins can insert batches for active assigned pharmacy"
  on public.medicine_batches for insert
  to authenticated
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  );

create policy "Admins can update batches for active assigned pharmacy"
  on public.medicine_batches for update
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  )
  with check (
    private.is_active_pharmacy(pharmacy_id)
    and private.is_pharmacy_admin(pharmacy_id)
  );

create policy "Owners and managers can delete batches"
  on public.medicine_batches for delete
  to authenticated
  using (
    private.is_active_pharmacy(pharmacy_id)
    and private.has_pharmacy_role(pharmacy_id, array['owner', 'manager']::public.pharmacy_admin_role[])
  );
