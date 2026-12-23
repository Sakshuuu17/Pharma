/**
 * PharmaSite by VinayakAI — Phase 2 Live Auth & Multi-Tenant Test Suite
 *
 * Executes against LOCAL Supabase (`http://127.0.0.1:54321`) using the seed
 * fixtures from `supabase/seed.sql`. Never run against production.
 *
 * Run:
 *   node scripts/test-phase2-auth.mjs
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!PUBLISHABLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Run with: node --env-file=.env.local " + process.argv[1]);
}

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";
const MED_A_ID = "c0000000-0000-0000-0000-000000000001";
const MED_B_ID = "c0000000-0000-0000-0000-000000000002";

if (!SUPABASE_URL.includes("127.0.0.1") && !SUPABASE_URL.includes("localhost")) {
  throw new Error("Refusing to run local dev auth tests against a non-local URL.");
}

function makeClient() {
  return createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

// 1. Valid admin login
await test("Valid admin login succeeds (owner-a@pharmasite.local)", async () => {
  const client = makeClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });
  assert.equal(error, null);
  assert.ok(data.session?.access_token);
  assert.equal(data.user?.email, "owner-a@pharmasite.local");
});

// 2. Invalid credentials rejected
await test("Invalid credentials are rejected cleanly", async () => {
  const client = makeClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: "WrongPassword#999",
  });
  assert.ok(error);
  assert.equal(data.session, null);
});

// 3. Logout invalidates local session
await test("Logout clears session and subsequent getUser fails", async () => {
  const client = makeClient();
  const { error: signInErr } = await client.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });
  assert.equal(signInErr, null);

  const { error: signOutErr } = await client.auth.signOut();
  assert.equal(signOutErr, null);

  const { data } = await client.auth.getUser();
  assert.equal(data.user, null);
});

// 4. Password reset request returns no enumeration error for existing or unknown emails
await test("Password reset request behaves identically for existing and unknown emails", async () => {
  const client = makeClient();
  const redirectTo = "http://localhost:3000/auth/callback?next=/admin/update-password";

  const existing = await client.auth.resetPasswordForEmail(
    "owner-a@pharmasite.local",
    { redirectTo }
  );
  const unknown = await client.auth.resetPasswordForEmail(
    "does-not-exist@pharmasite.local",
    { redirectTo }
  );

  assert.equal(existing.error, null);
  assert.equal(unknown.error, null);
});

// 5. Unauthenticated access to private base table denied
await test("Unauthenticated anon client cannot read public.pharmacies directly", async () => {
  const client = makeClient();
  const { data, error } = await client.from("pharmacies").select("id, drug_licence_number");
  assert.ok(error, "Expected permission denied error for anon on base table");
  assert.equal(data, null);
});

// 6. Authenticated user without membership sees zero pharmacy records
await test("Authenticated outsider without membership cannot access admin pharmacy data", async () => {
  const client = makeClient();
  const { error: signInErr } = await client.auth.signInWithPassword({
    email: "outsider@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });
  assert.equal(signInErr, null);

  const { data: memberships } = await client.from("pharmacy_admins").select("id");
  const { data: meds } = await client.from("medicines").select("id");

  assert.equal(memberships?.length ?? 0, 0);
  assert.equal(meds?.length ?? 0, 0);
});

// 7. Authorized owner can read their own pharmacy & private medicine
await test("Authorized owner-a can read Pharmacy A and its private medicine", async () => {
  const client = makeClient();
  const { data: authData } = await client.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const { data: membership, error: memErr } = await client
    .from("pharmacy_admins")
    .select("pharmacy_id, role")
    .eq("pharmacy_id", PHARMACY_A_ID)
    .eq("user_id", authData.user.id)
    .maybeSingle();

  assert.equal(memErr, null);
  assert.equal(membership?.role, "owner");

  const { data: medA } = await client
    .from("medicines")
    .select("id")
    .eq("id", MED_A_ID)
    .maybeSingle();
  assert.equal(medA?.id, MED_A_ID);
});

// 8. Staff role cannot publish medicines
await test("Staff role is blocked from publishing medicines", async () => {
  const client = makeClient();
  await client.auth.signInWithPassword({
    email: "staff-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const { error } = await client
    .from("medicines")
    .update({ is_published: true })
    .eq("id", MED_A_ID);

  assert.ok(error, "Expected trigger error blocking staff from publishing medicines");
});

// 9. Multiple pharmacy memberships work for dual-owner
await test("Dual-pharmacy owner sees both Pharmacy A and Pharmacy B memberships", async () => {
  const client = makeClient();
  const { data: authData } = await client.auth.signInWithPassword({
    email: "dual-owner@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const { data: memberships, error } = await client
    .from("pharmacy_admins")
    .select("pharmacy_id, role")
    .eq("user_id", authData.user.id)
    .order("pharmacy_id");

  assert.equal(error, null);
  assert.equal(memberships?.length, 2);
  assert.deepEqual(
    memberships?.map((m) => m.pharmacy_id),
    [PHARMACY_A_ID, PHARMACY_B_ID]
  );
});

// 10. Cross-pharmacy access prevention (owner-a cannot read Pharmacy B's private medicine
//     and dual-owner cannot reassign pharmacy_id across tenants)
await test("Cross-pharmacy isolation blocks reading B's private med and mutating pharmacy_id", async () => {
  const ownerA = makeClient();
  await ownerA.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });
  const { data: medB } = await ownerA
    .from("medicines")
    .select("id")
    .eq("id", MED_B_ID)
    .maybeSingle();
  assert.equal(medB, null, "owner-a must not read Pharmacy B's unpublished medicine");

  const dualOwner = makeClient();
  await dualOwner.auth.signInWithPassword({
    email: "dual-owner@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });
  const { error: reassignErr } = await dualOwner
    .from("medicines")
    .update({ pharmacy_id: PHARMACY_B_ID })
    .eq("id", MED_A_ID);
  assert.ok(reassignErr, "Expected immutability trigger error when changing pharmacy_id");
});

console.log(`\nALL ${passed}/10 PHASE 2 AUTH & TENANT ISOLATION TESTS PASSED.`);
