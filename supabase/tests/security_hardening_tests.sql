-- =============================================================================
-- PharmaSite by VinayakAI — Repeatable Phase 1B Security Verification Suite
-- File: supabase/tests/security_hardening_tests.sql
--
-- How to run against a local Supabase / PostgreSQL database:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/security_hardening_tests.sql
--
-- Runs completely inside a transaction and ends with ROLLBACK so zero test
-- data persists. Raises an exception if any security invariant fails.
-- =============================================================================

begin;

-- Test fixtures (created as migration/superuser before switching roles)
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner-a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'owner-b@example.test'),
  ('33333333-3333-3333-3333-333333333333', 'staff-a@example.test'),
  ('44444444-4444-4444-4444-444444444444', 'dual-owner@example.test'),
  ('55555555-5555-5555-5555-555555555555', 'outsider@example.test'),
  ('66666666-6666-6666-6666-666666666666', 'manager-a@example.test')
on conflict (id) do nothing;

insert into public.pharmacies (
  id, slug, name, is_active, is_published,
  drug_licence_number, licence_document_path, licence_is_published, licence_verification_status
) values
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pharmacy-a', 'Pharmacy A', true, true,
    'UP-LIC-SECRET-A', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/licences/a.pdf', false, 'unverified'
  ),
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'pharmacy-b', 'Pharmacy B', true, true,
    'UP-LIC-PUBLIC-B', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/licences/b.pdf', true, 'verified'
  ),
  (
    'cccccccc-cccc-cccc-cccc-cccccccccccc', 'pharmacy-c-suspended', 'Pharmacy C Suspended', false, false,
    'UP-LIC-C', 'cccccccc-cccc-cccc-cccc-cccccccccccc/licences/c.pdf', false, 'unverified'
  );

insert into public.pharmacy_admins (pharmacy_id, user_id, role, is_active) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'owner', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'owner', true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'staff', true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '44444444-4444-4444-4444-444444444444', 'owner', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '44444444-4444-4444-4444-444444444444', 'owner', true),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111', 'owner', true);

insert into public.medicines (id, pharmacy_id, name, is_published) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Secret Draft Med A', false),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Private Med B', false);

insert into public.audit_logs (id, pharmacy_id, actor_user_id, action, entity_type) values
  ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'TEST_INIT', 'pharmacy');

insert into storage.objects (bucket_id, name) values
  ('compliance-documents', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/licences/b.pdf'),
  ('public-branding', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/logo/b-logo.png');

insert into public.pharmacy_admins (pharmacy_id, user_id, role, is_active) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '66666666-6666-6666-6666-666666666666', 'manager', true)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Test 1 & 2: Anonymous cannot read base tables or unpublished licence fields,
--             but CAN read explicitly published public pharmacy profiles.
-- -----------------------------------------------------------------------------
set local role anon;

do $$
declare
  v_denied boolean := false;
  v_lic_a text;
  v_lic_b text;
begin
  -- Test 1a: Direct base-table SELECT must fail for anon
  begin
    perform drug_licence_number from public.pharmacies;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  if not v_denied then
    raise exception 'FAIL [Test 1a]: anon was able to query public.pharmacies directly';
  end if;

  -- Test 1b: Unpublished licence on Pharmacy A must be masked to NULL in view
  select drug_licence_number into v_lic_a
  from public.public_pharmacy_profiles
  where slug = 'pharmacy-a';
  if v_lic_a is not null then
    raise exception 'FAIL [Test 1b]: unpublished licence leaked for pharmacy-a';
  end if;

  -- Test 2: Explicitly published licence on Pharmacy B IS readable
  select drug_licence_number into v_lic_b
  from public.public_pharmacy_profiles
  where slug = 'pharmacy-b';
  if v_lic_b <> 'UP-LIC-PUBLIC-B' then
    raise exception 'FAIL [Test 2]: expected published licence for pharmacy-b, got %', v_lic_b;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 3, 5, 8, 9, 10: Pharmacy A owner isolation, verification guard,
--                      storage isolation, suspended tenant block, audit immutability
-- -----------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

do $$
declare
  v_count integer;
  v_blocked boolean;
begin
  -- Test 3: Pharmacy A admin cannot read Pharmacy B's unpublished medicine
  select count(*) into v_count
  from public.medicines
  where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  if v_count <> 0 then
    raise exception 'FAIL [Test 3]: Pharmacy A admin read Pharmacy B private medicine';
  end if;

  -- Test 7: Authorized Pharmacy A owner CAN read own pharmacy admin data
  select count(*) into v_count
  from public.pharmacies
  where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 1 then
    raise exception 'FAIL [Test 7]: Pharmacy A owner could not read own pharmacy';
  end if;

  -- Test 5: Admin cannot mark their own licence as verified
  v_blocked := false;
  begin
    update public.pharmacies
    set licence_verification_status = 'verified'
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 5]: Pharmacy A owner self-verified licence';
  end if;

  -- Test 8: Pharmacy A admin cannot read Pharmacy B compliance documents
  select count(*) into v_count
  from storage.objects
  where bucket_id = 'compliance-documents'
    and name = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/licences/b.pdf';
  if v_count <> 0 then
    raise exception 'FAIL [Test 8]: Pharmacy A admin accessed Pharmacy B compliance document';
  end if;

  -- Test 9: Suspended Pharmacy C cannot be updated by its owner
  update public.pharmacies
  set name = 'Should Not Change'
  where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL [Test 9]: suspended pharmacy was updated by admin';
  end if;

  -- Test 10: Audit logs cannot be edited or deleted
  v_blocked := false;
  begin
    update public.audit_logs
    set action = 'TAMPERED'
    where id = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  exception when insufficient_privilege or raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 10a]: audit_logs update was not blocked';
  end if;

  v_blocked := false;
  begin
    delete from public.audit_logs
    where id = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  exception when insufficient_privilege or raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 10b]: audit_logs delete was not blocked';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 4: Even a dual-pharmacy owner CANNOT mutate pharmacy_id after insert
-- -----------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

do $$
declare
  v_blocked boolean := false;
begin
  begin
    update public.medicines
    set pharmacy_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 4]: dual-pharmacy owner mutated pharmacy_id';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 6: Authenticated outsider with no membership sees zero admin rows
-- -----------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.pharmacies;
  if v_count <> 0 then
    raise exception 'FAIL [Test 6]: outsider read % pharmacy admin rows', v_count;
  end if;

  select count(*) into v_count from public.audit_logs;
  if v_count <> 0 then
    raise exception 'FAIL [Test 6]: outsider read % audit_logs rows', v_count;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 11: Public views never expose unpublished records or private paths
-- -----------------------------------------------------------------------------
reset role;
set local role anon;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.public_medicines
  where id in ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
  if v_count <> 0 then
    raise exception 'FAIL [Test 11a]: public_medicines exposed unpublished records';
  end if;

  select count(*) into v_count
  from information_schema.columns
  where table_schema = 'public'
    and table_name in (
      'public_pharmacy_profiles',
      'public_pharmacists',
      'public_medicines',
      'public_stock_publications'
    )
    and column_name in (
      'licence_document_path',
      'document_storage_path',
      'licence_verified_by',
      'verified_by',
      'published_by',
      'created_by'
    );
  if v_count <> 0 then
    raise exception 'FAIL [Test 11b]: sensitive internal column exposed on public view';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 12: Staff CANNOT publish medicines; Owner/Manager CAN publish
-- -----------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

do $$
declare
  v_blocked boolean := false;
begin
  begin
    update public.medicines
    set is_published = true
    where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 12a]: staff user was able to publish medicine';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', true);
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', true);

do $$
declare
  v_pub boolean;
begin
  update public.medicines
  set is_published = true
  where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
  returning is_published into v_pub;
  if v_pub is distinct from true then
    raise exception 'FAIL [Test 12b]: manager could not publish medicine';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 13: Cross-tenant branding modify & compliance document delete blocked
-- -----------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

do $$
declare
  v_count integer;
  v_blocked boolean;
begin
  update storage.objects
  set name = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/logo/hijacked.png'
  where bucket_id = 'public-branding'
    and name = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/logo/b-logo.png';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL [Test 13a]: Pharmacy A modified Pharmacy B branding asset';
  end if;

  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects
  where bucket_id = 'compliance-documents'
    and name = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/licences/b.pdf';
  get diagnostics v_count = row_count;
  perform set_config('storage.allow_delete_query', 'false', true);
  if v_count <> 0 then
    raise exception 'FAIL [Test 13b]: Pharmacy A deleted Pharmacy B compliance document';
  end if;

  -- Test 14: Suspended Pharmacy C cannot upload compliance documents
  v_blocked := false;
  begin
    insert into storage.objects (bucket_id, name)
    values ('compliance-documents', 'cccccccc-cccc-cccc-cccc-cccccccccccc/licences/new.pdf');
  exception when insufficient_privilege or check_violation or others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 14]: suspended pharmacy uploaded compliance document';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 15: Dual-pharmacy owner CAN read both A and B (multi-membership works)
-- -----------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.pharmacies
  where id in (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  );
  if v_count <> 2 then
    raise exception 'FAIL [Test 15]: dual-pharmacy owner expected 2 pharmacies, got %', v_count;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Test 16: Duplicate primary pharmacist for same pharmacy rejected
-- -----------------------------------------------------------------------------
reset role;
do $$
declare
  v_blocked boolean := false;
begin
  insert into public.pharmacists (pharmacy_id, full_name, registration_number, is_primary)
  values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Pharmacist One', 'UP-REG-001', true);

  begin
    insert into public.pharmacists (pharmacy_id, full_name, registration_number, is_primary)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Pharmacist Two', 'UP-REG-002', true);
  exception when unique_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL [Test 16]: duplicate primary pharmacist was permitted';
  end if;
end $$;

rollback;
