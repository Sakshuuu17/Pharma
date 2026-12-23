-- =============================================================================
-- PharmaSite by VinayakAI — Phase 3E: Weekly Stock Publication
-- Migration: 20261223000006_weekly_stock_publications.sql
--
-- Design Decisions (Approved):
--   1. Public snapshots expose ONLY availability classification (`in_stock`,
--      `limited_stock`, `out_of_stock`) computed server-side from active,
--      non-expired batches vs. `reorder_threshold` — NEVER exact quantities,
--      batch identifiers, reorder thresholds, or internal descriptions.
--   2. At most ONE `published` stock snapshot per pharmacy at a time
--      (enforced by partial unique index + row-level lock in atomic RPC).
--   3. Once a snapshot is `published` or `archived`, its `snapshot_data`,
--      `item_count`, `title`, `summary`, and `effective_from` are immutable.
--   4. Unpublishing (`archived`) immediately removes the snapshot from
--      `public.public_stock_publications`.
-- =============================================================================

-- 1. Partial unique index: at most one published snapshot per pharmacy
create unique index if not exists idx_stock_publications_one_published_per_pharmacy
  on public.stock_publications (pharmacy_id)
  where status = 'published';

-- 2. Harden guard trigger: freeze snapshot payload once published or archived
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
      else
        new.published_at := null;
        new.published_by := null;
      end if;
    elsif tg_op = 'UPDATE' then
      if new.created_by is distinct from old.created_by then
        raise exception 'created_by cannot be modified';
      end if;

      -- Snapshot contents are immutable once published or archived.
      if old.status in ('published', 'archived') then
        if new.snapshot_data is distinct from old.snapshot_data
           or new.item_count is distinct from old.item_count
           or new.title is distinct from old.title
           or new.summary is distinct from old.summary
           or new.effective_from is distinct from old.effective_from then
          raise exception 'Published or archived stock publication snapshots are immutable';
        end if;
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

-- 3. Atomic SECURITY INVOKER RPC: generate snapshot server-side and save/publish
-- Never trusts client-provided quantities or snapshot arrays.
create or replace function public.create_and_publish_stock_snapshot(
  target_pharmacy_id uuid,
  p_title text,
  p_summary text default null,
  p_publish boolean default false
)
returns public.stock_publications
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_snapshot jsonb;
  v_item_count integer;
  v_result public.stock_publications;
begin
  -- Verify caller is an owner/manager of an active pharmacy.
  if not private.is_active_pharmacy(target_pharmacy_id) then
    raise exception 'Pharmacy is inactive or does not exist';
  end if;

  if not private.has_pharmacy_role(
    target_pharmacy_id,
    array['owner', 'manager']::public.pharmacy_admin_role[]
  ) then
    raise exception 'Only owners and managers may create stock publications';
  end if;

  if p_title is null or length(trim(p_title)) < 3 then
    raise exception 'Publication title must be at least 3 characters';
  end if;

  -- Serialize concurrent publication attempts for this pharmacy.
  perform id
  from public.pharmacies
  where id = target_pharmacy_id
  for update;

  -- Build public-safe snapshot strictly from active, approved medicines
  -- and active, non-expired batches. Exposes NO quantities, batch IDs,
  -- or reorder thresholds.
  with eligible as (
    select
      m.id,
      m.name,
      m.generic_name,
      m.strength,
      m.dosage_form,
      m.pack_size,
      m.category,
      m.manufacturer,
      m.mrp_inr,
      m.reorder_threshold,
      coalesce(sum(b.quantity), 0)::integer as available_qty
    from public.medicines m
    left join public.medicine_batches b
      on b.medicine_id = m.id
     and b.pharmacy_id = m.pharmacy_id
     and b.is_active = true
     and (b.expiry_date is null or b.expiry_date >= current_date)
    where m.pharmacy_id = target_pharmacy_id
      and m.is_active = true
      and m.is_published = true
    group by m.id
    order by m.name asc
  ),
  classified as (
    select
      jsonb_build_object(
        'medicine_id', e.id,
        'name', e.name,
        'generic_name', e.generic_name,
        'strength', e.strength,
        'dosage_form', e.dosage_form,
        'pack_size', e.pack_size,
        'category', e.category,
        'manufacturer', e.manufacturer,
        'mrp_inr', e.mrp_inr,
        'availability_status',
          case
            when e.available_qty <= 0 then 'out_of_stock'
            when e.reorder_threshold is not null and e.available_qty <= e.reorder_threshold then 'limited_stock'
            else 'in_stock'
          end
      ) as item
    from eligible e
  )
  select
    coalesce(jsonb_agg(item), '[]'::jsonb),
    count(*)::integer
  into v_snapshot, v_item_count
  from classified;

  -- Archive any currently published snapshot atomically before publishing new one.
  if p_publish then
    update public.stock_publications
    set status = 'archived'
    where pharmacy_id = target_pharmacy_id
      and status = 'published';
  end if;

  insert into public.stock_publications (
    pharmacy_id,
    title,
    summary,
    status,
    item_count,
    snapshot_data,
    disclosure_metadata,
    effective_from,
    published_at,
    published_by,
    created_by
  ) values (
    target_pharmacy_id,
    trim(p_title),
    nullif(trim(coalesce(p_summary, '')), ''),
    case when p_publish then 'published'::public.publication_status else 'draft'::public.publication_status end,
    v_item_count,
    v_snapshot,
    jsonb_build_object('mode', 'availability_status_only', 'excludes_expired_batches', true),
    timezone('utc', now()),
    case when p_publish then timezone('utc', now()) else null end,
    case when p_publish then (select auth.uid()) else null end,
    (select auth.uid())
  )
  returning * into v_result;

  return v_result;
end;
$$;

revoke all on function public.create_and_publish_stock_snapshot(uuid, text, text, boolean) from public, anon;
grant execute on function public.create_and_publish_stock_snapshot(uuid, text, text, boolean) to authenticated;

-- 4. Atomic SECURITY INVOKER RPC: publish or unpublish (archive) an existing snapshot
create or replace function public.set_stock_publication_status(
  target_publication_id uuid,
  target_status public.publication_status
)
returns public.stock_publications
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pharmacy_id uuid;
  v_result public.stock_publications;
begin
  select pharmacy_id into v_pharmacy_id
  from public.stock_publications
  where id = target_publication_id;

  if v_pharmacy_id is null then
    raise exception 'Stock publication not found';
  end if;

  if not private.is_active_pharmacy(v_pharmacy_id) then
    raise exception 'Pharmacy is inactive';
  end if;

  if not private.has_pharmacy_role(
    v_pharmacy_id,
    array['owner', 'manager']::public.pharmacy_admin_role[]
  ) then
    raise exception 'Only owners and managers may publish or unpublish stock updates';
  end if;

  -- Serialize concurrent publish/archive operations for this pharmacy.
  perform id
  from public.pharmacies
  where id = v_pharmacy_id
  for update;

  if target_status = 'published' then
    update public.stock_publications
    set status = 'archived'
    where pharmacy_id = v_pharmacy_id
      and status = 'published'
      and id <> target_publication_id;
  end if;

  update public.stock_publications
  set status = target_status
  where id = target_publication_id
    and pharmacy_id = v_pharmacy_id
  returning * into v_result;

  return v_result;
end;
$$;

revoke all on function public.set_stock_publication_status(uuid, public.publication_status) from public, anon;
grant execute on function public.set_stock_publication_status(uuid, public.publication_status) to authenticated;
