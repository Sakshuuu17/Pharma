-- =============================================================================
-- PharmaSite by VinayakAI — Phase 3E Hardening Migration
-- Migration: 20261223000007_harden_stock_publications.sql
--
-- Dependency & Security Rationale:
--   1. Revoking direct INSERT/UPDATE on `public.stock_publications` from
--      `authenticated` blocks clients from forging `snapshot_data` or bypassing
--      lifecycle checks via PostgREST.
--   2. Because `SECURITY INVOKER` functions run with the caller's revoked
--      privileges, the two narrow publication RPCs MUST run as
--      `SECURITY DEFINER` with `SET search_path = ''`, explicit `auth.uid()`
--      checks, `private.is_active_pharmacy()`, `private.has_pharmacy_role()`,
--      and `REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated;`.
--   3. Both RPCs write to `public.audit_logs` inside the same transaction so
--      an audit failure rolls back the publication change atomically.
--      Existing `audit_logs` RLS policies remain intact and unweakened.
--   4. Irreversible lifecycle transitions enforced at DB level:
--        draft     -> published | archived
--        published -> archived
--        archived  -> (terminal; no transitions allowed)
--   5. `private.guard_medicines_privileged_fields()` blocks setting
--      `is_published = true` on inactive medicines even via direct PostgREST.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Revoke direct client writes on `public.stock_publications` (keep SELECT)
-- -----------------------------------------------------------------------------
revoke insert, update, delete, truncate on table public.stock_publications from authenticated;

drop policy if exists "Owners and managers can insert stock publications" on public.stock_publications;
drop policy if exists "Owners and managers can update stock publications" on public.stock_publications;

-- -----------------------------------------------------------------------------
-- 2. Enforce irreversible lifecycle transitions in trigger (defense in depth)
-- -----------------------------------------------------------------------------
create or replace function private.guard_stock_publications_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.is_client_role() then
      new.created_by := (select auth.uid());
    end if;
    if new.status = 'published' then
      new.published_at := coalesce(new.published_at, timezone('utc', now()));
      new.published_by := coalesce(new.published_by, (select auth.uid()));
    else
      new.published_at := null;
      new.published_by := null;
    end if;
  elsif tg_op = 'UPDATE' then
    if private.is_client_role() and new.created_by is distinct from old.created_by then
      raise exception 'created_by cannot be modified';
    end if;

    -- Irreversible lifecycle enforcement (applies to ALL callers)
    if new.status is distinct from old.status then
      if old.status = 'archived' then
        raise exception 'Archived stock publications are terminal and cannot change status';
      elsif old.status = 'published' and new.status <> 'archived' then
        raise exception 'Published stock publications may only transition to archived';
      elsif old.status = 'draft' and new.status not in ('published', 'archived') then
        raise exception 'Invalid draft transition to %', new.status;
      end if;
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
      new.published_by := coalesce(new.published_by, (select auth.uid()));
    elsif private.is_client_role() and new.published_by is distinct from old.published_by then
      raise exception 'published_by cannot be forged';
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Harden `private.guard_medicines_privileged_fields()` for inactive check
-- -----------------------------------------------------------------------------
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
        if new.is_active = false then
          raise exception 'Inactive medicines cannot be approved for publication';
        end if;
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
      if new.is_published = true and new.is_active = false then
        raise exception 'Inactive medicines cannot be approved for publication';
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

-- -----------------------------------------------------------------------------
-- 4. Atomic SECURITY DEFINER RPC: create draft or publish snapshot + audit log
-- -----------------------------------------------------------------------------
create or replace function public.create_and_publish_stock_snapshot(
  target_pharmacy_id uuid,
  p_title text,
  p_summary text default null,
  p_publish boolean default false
)
returns public.stock_publications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_snapshot jsonb;
  v_item_count integer;
  v_result public.stock_publications;
  v_archived_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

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

  if p_publish then
    for v_archived_id in
      update public.stock_publications
      set status = 'archived'
      where pharmacy_id = target_pharmacy_id
        and status = 'published'
      returning id
    loop
      insert into public.audit_logs (
        pharmacy_id, actor_user_id, action, entity_type, entity_id, metadata
      ) values (
        target_pharmacy_id, v_actor, 'STOCK_PUBLICATION_AUTO_ARCHIVED',
        'stock_publication', v_archived_id, jsonb_build_object('reason', 'superseded')
      );
    end loop;
  end if;

  insert into public.stock_publications (
    pharmacy_id, title, summary, status, item_count, snapshot_data,
    disclosure_metadata, effective_from, published_at, published_by, created_by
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
    case when p_publish then v_actor else null end,
    v_actor
  )
  returning * into v_result;

  -- Atomic audit log inside same transaction
  insert into public.audit_logs (
    pharmacy_id, actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    target_pharmacy_id,
    v_actor,
    case when p_publish then 'STOCK_PUBLICATION_PUBLISHED' else 'STOCK_PUBLICATION_CREATED' end,
    'stock_publication',
    v_result.id,
    jsonb_build_object('title', v_result.title, 'item_count', v_result.item_count)
  );

  return v_result;
end;
$$;

revoke all on function public.create_and_publish_stock_snapshot(uuid, text, text, boolean) from public, anon;
grant execute on function public.create_and_publish_stock_snapshot(uuid, text, text, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Atomic SECURITY DEFINER RPC: irreversible status change + audit log
-- -----------------------------------------------------------------------------
create or replace function public.set_stock_publication_status(
  target_publication_id uuid,
  target_status public.publication_status
)
returns public.stock_publications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_pharmacy_id uuid;
  v_current_status public.publication_status;
  v_archived_id uuid;
  v_result public.stock_publications;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  select pharmacy_id, status into v_pharmacy_id, v_current_status
  from public.stock_publications
  where id = target_publication_id
  for update;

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

  -- Enforce irreversible lifecycle transitions explicitly
  if v_current_status = 'archived' then
    raise exception 'Archived stock publications are terminal and cannot change status';
  elsif v_current_status = 'published' and target_status <> 'archived' then
    raise exception 'Published stock publications may only transition to archived';
  elsif v_current_status = 'draft' and target_status not in ('published', 'archived') then
    raise exception 'Invalid draft transition to %', target_status;
  end if;

  if v_current_status = target_status then
    raise exception 'Stock publication is already %', target_status;
  end if;

  -- Serialize concurrent publish/archive operations for this pharmacy.
  perform id
  from public.pharmacies
  where id = v_pharmacy_id
  for update;

  if target_status = 'published' then
    for v_archived_id in
      update public.stock_publications
      set status = 'archived'
      where pharmacy_id = v_pharmacy_id
        and status = 'published'
        and id <> target_publication_id
      returning id
    loop
      insert into public.audit_logs (
        pharmacy_id, actor_user_id, action, entity_type, entity_id, metadata
      ) values (
        v_pharmacy_id, v_actor, 'STOCK_PUBLICATION_AUTO_ARCHIVED',
        'stock_publication', v_archived_id, jsonb_build_object('reason', 'superseded')
      );
    end loop;
  end if;

  update public.stock_publications
  set status = target_status,
      published_at = case when target_status = 'published' then timezone('utc', now()) else published_at end,
      published_by = case when target_status = 'published' then v_actor else published_by end
  where id = target_publication_id
    and pharmacy_id = v_pharmacy_id
  returning * into v_result;

  -- Atomic audit log inside same transaction
  insert into public.audit_logs (
    pharmacy_id, actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    v_pharmacy_id,
    v_actor,
    case when target_status = 'published' then 'STOCK_PUBLICATION_PUBLISHED' else 'STOCK_PUBLICATION_UNPUBLISHED' end,
    'stock_publication',
    v_result.id,
    jsonb_build_object('previous_status', v_current_status, 'new_status', target_status)
  );

  return v_result;
end;
$$;

revoke all on function public.set_stock_publication_status(uuid, public.publication_status) from public, anon;
grant execute on function public.set_stock_publication_status(uuid, public.publication_status) to authenticated;
