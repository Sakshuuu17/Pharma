-- =============================================================================
-- PharmaSite by VinayakAI — LOCAL DEVELOPMENT SEED DATA
-- Strictly for local Supabase testing (`supabase db reset`).
-- Do NOT use these fixture credentials in staging or production.
--
-- Local fixture accounts (password for all local dev accounts: LocalDev#2026):
--   owner-a@pharmasite.local     -> owner of Arogya Medical Store (Lucknow)
--   dual-owner@pharmasite.local  -> owner of BOTH Arogya & Navjeevan Chemist
--   staff-a@pharmasite.local     -> staff at Arogya Medical Store
--   outsider@pharmasite.local    -> authenticated user with NO pharmacy membership
-- =============================================================================

-- Ensure pgcrypto is accessible in extensions schema for bcrypt password hashes
do $$
declare
  v_instance_id uuid := '00000000-0000-0000-0000-000000000000';
  v_pw_hash text := extensions.crypt('LocalDev#2026', extensions.gen_salt('bf'));
begin
  -- 1. Seed local auth.users
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, email_change,
    email_change_token_new, recovery_token
  ) values
    (
      '10000000-0000-0000-0000-000000000001', v_instance_id, 'authenticated', 'authenticated',
      'owner-a@pharmasite.local', v_pw_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Ramesh Sharma"}'::jsonb,
      now(), now(), '', '', '', ''
    ),
    (
      '10000000-0000-0000-0000-000000000002', v_instance_id, 'authenticated', 'authenticated',
      'dual-owner@pharmasite.local', v_pw_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Dr. Kavita Verma"}'::jsonb,
      now(), now(), '', '', '', ''
    ),
    (
      '10000000-0000-0000-0000-000000000003', v_instance_id, 'authenticated', 'authenticated',
      'staff-a@pharmasite.local', v_pw_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Amit Tiwari"}'::jsonb,
      now(), now(), '', '', '', ''
    ),
    (
      '10000000-0000-0000-0000-000000000004', v_instance_id, 'authenticated', 'authenticated',
      'outsider@pharmasite.local', v_pw_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Unassigned Visitor"}'::jsonb,
      now(), now(), '', '', '', ''
    )
  on conflict (id) do nothing;

  -- 2. Seed matching auth.identities for email provider
  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values
    (
      '20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000001',
      jsonb_build_object('sub', '10000000-0000-0000-0000-000000000001', 'email', 'owner-a@pharmasite.local'),
      'email', '10000000-0000-0000-0000-000000000001', now(), now(), now()
    ),
    (
      '20000000-0000-0000-0000-000000000002',
      '10000000-0000-0000-0000-000000000002',
      jsonb_build_object('sub', '10000000-0000-0000-0000-000000000002', 'email', 'dual-owner@pharmasite.local'),
      'email', '10000000-0000-0000-0000-000000000002', now(), now(), now()
    ),
    (
      '20000000-0000-0000-0000-000000000003',
      '10000000-0000-0000-0000-000000000003',
      jsonb_build_object('sub', '10000000-0000-0000-0000-000000000003', 'email', 'staff-a@pharmasite.local'),
      'email', '10000000-0000-0000-0000-000000000003', now(), now(), now()
    ),
    (
      '20000000-0000-0000-0000-000000000004',
      '10000000-0000-0000-0000-000000000004',
      jsonb_build_object('sub', '10000000-0000-0000-0000-000000000004', 'email', 'outsider@pharmasite.local'),
      'email', '10000000-0000-0000-0000-000000000004', now(), now(), now()
    )
  on conflict (provider, provider_id) do nothing;
end $$;

-- 3. Seed local pharmacies
insert into public.pharmacies (
  id, slug, name, legal_name, tagline, phone, email,
  address_line1, city, district, state, postal_code,
  drug_licence_number, licence_type, licence_verification_status, licence_is_published,
  is_active, is_published, published_at
) values
  (
    'a0000000-0000-0000-0000-000000000001',
    'arogya-medical-lucknow',
    'Arogya Medical Store',
    'Arogya Retail Pharmacy Pvt. Ltd.',
    'Neighborhood prescription & OTC pharmacy serving Gomti Nagar.',
    '+91 522 400 1001',
    'contact@arogya.local',
    '14/2 Vibhuti Khand, Gomti Nagar',
    'Lucknow',
    'Lucknow',
    'Uttar Pradesh',
    '226010',
    'UP-LKO-20B-001234',
    'Form 20B / 21B',
    'unverified',
    false,
    true,
    true,
    now()
  ),
  (
    'b0000000-0000-0000-0000-000000000002',
    'navjeevan-chemist-kanpur',
    'Navjeevan Chemist',
    'Navjeevan Healthcare & Diagnostics',
    'Community pharmacy and essential medicines counter.',
    null,
    'desk@navjeevan.local',
    null,
    'Kanpur',
    'Kanpur Nagar',
    'Uttar Pradesh',
    '208001',
    'UP-KNP-20B-005678',
    'Form 20B / 21B',
    'verified',
    true,
    true,
    true,
    now()
  )
on conflict (id) do nothing;

-- 4. Seed pharmacy_admins memberships
insert into public.pharmacy_admins (pharmacy_id, user_id, role, display_name, is_active) values
  ('a0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'owner', 'Ramesh Sharma', true),
  ('a0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'owner', 'Dr. Kavita Verma', true),
  ('b0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'owner', 'Dr. Kavita Verma', true),
  ('a0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'staff', 'Amit Tiwari', true)
on conflict (pharmacy_id, user_id) do nothing;

-- 5. Seed minimal private medicine records (for cross-tenant & role restriction tests)
insert into public.medicines (id, pharmacy_id, name, availability_status, is_published) values
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Paracetamol 500mg (Draft A)', 'in_stock', false),
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'Amoxicillin 500mg (Private B)', 'in_stock', false)
on conflict (id) do nothing;
