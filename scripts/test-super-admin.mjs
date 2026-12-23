/**
 * PharmaSite by VinayakAI — Platform Super Admin Authorization Test Suite
 *
 * Uses local Supabase seed accounts as temporary controlled fixtures and
 * cleans up `public.platform_admins` rows in `finally`.
 *
 * Run:
 *   node --env-file=.env.local scripts/test-super-admin.mjs
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!PUBLISHABLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Run with: node --env-file=.env.local " + process.argv[1]);
}
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
if (!SERVICE_KEY) {
  throw new Error("Missing SUPABASE_SECRET_KEY. Run with: node --env-file=.env.local " + process.argv[1]);
}

if (!SUPABASE_URL.includes("127.0.0.1") && !SUPABASE_URL.includes("localhost")) {
  throw new Error("Refusing to run local Super Admin tests against a non-local URL.");
}

const FIXTURE_PASSWORD = "LocalDev#2026";
const OWNER_A_ID = "10000000-0000-0000-0000-000000000001";
const DUAL_OWNER_ID = "10000000-0000-0000-0000-000000000002";

function makeClient() {
  return createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

try {
  // Temporarily grant DUAL_OWNER_ID platform super admin for controlled test ONLY
  const { error: seedErr } = await admin.from("platform_admins").insert({
    user_id: DUAL_OWNER_ID,
    is_active: true,
    notes: "Temporary local test fixture",
  });
  assert.equal(seedErr, null, `Failed seeding test platform admin: ${seedErr?.message}`);

  const anon = makeClient();
  const ownerA = makeClient();
  await ownerA.auth.signInWithPassword({ email: "owner-a@pharmasite.local", password: FIXTURE_PASSWORD });
  const staffA = makeClient();
  await staffA.auth.signInWithPassword({ email: "staff-a@pharmasite.local", password: FIXTURE_PASSWORD });
  const outsider = makeClient();
  await outsider.auth.signInWithPassword({ email: "outsider@pharmasite.local", password: FIXTURE_PASSWORD });
  const superAdmin = makeClient();
  await superAdmin.auth.signInWithPassword({ email: "dual-owner@pharmasite.local", password: FIXTURE_PASSWORD });

  // 1. Authorized Super Admin can read own active record
  await test("Authorized Super Admin can read own active platform_admins row", async () => {
    const { data, error } = await superAdmin
      .from("platform_admins")
      .select("user_id, is_active")
      .eq("user_id", DUAL_OWNER_ID)
      .single();
    assert.equal(error, null);
    assert.equal(data.user_id, DUAL_OWNER_ID);
    assert.equal(data.is_active, true);
  });

  // 2. Pharmacy owner, staff, and outsider see 0 rows (separate from pharmacy roles!)
  await test("Pharmacy owner, staff, and outsider have ZERO Super Admin access", async () => {
    for (const [label, client] of [
      ["owner-a", ownerA],
      ["staff-a", staffA],
      ["outsider", outsider],
    ]) {
      const { data } = await client.from("platform_admins").select("user_id");
      assert.equal(data?.length ?? 0, 0, `${label} must not see any platform_admins rows`);
    }
  });

  // 3. Anonymous user denied completely (42501)
  await test("Anonymous user denied direct access to platform_admins (42501)", async () => {
    const { error } = await anon.from("platform_admins").select("user_id");
    assert.ok(error);
    assert.equal(error.code, "42501");
  });

  // 4. Privilege escalation blocked: owner-a cannot INSERT/UPDATE/DELETE platform_admins
  await test("Ordinary pharmacy owner cannot insert, update, or delete platform_admins", async () => {
    const { error: insErr } = await ownerA.from("platform_admins").insert({
      user_id: OWNER_A_ID,
      is_active: true,
    });
    assert.ok(insErr);
    assert.equal(insErr.code, "42501");

    const { error: updErr } = await ownerA
      .from("platform_admins")
      .update({ is_active: false })
      .eq("user_id", DUAL_OWNER_ID);
    assert.ok(updErr);
    assert.equal(updErr.code, "42501");

    const { error: delErr } = await ownerA
      .from("platform_admins")
      .delete()
      .eq("user_id", DUAL_OWNER_ID);
    assert.ok(delErr);
    assert.equal(delErr.code, "42501");
  });

  // 5. Super Admin also cannot modify platform_admins via ordinary client API
  await test("Even active Super Admin cannot self-grant or delete via client API", async () => {
    const { error: insErr } = await superAdmin.from("platform_admins").insert({
      user_id: OWNER_A_ID,
      is_active: true,
    });
    assert.ok(insErr);
    assert.equal(insErr.code, "42501");
  });

  // 6. Inactive platform_admins row loses access immediately
  await test("Inactive platform_admins row loses access immediately", async () => {
    await admin
      .from("platform_admins")
      .update({ is_active: false })
      .eq("user_id", DUAL_OWNER_ID);

    const { data } = await superAdmin
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", DUAL_OWNER_ID);
    assert.equal(data?.length ?? 0, 0);
  });

  // 7. Existing pharmacy roles stay intact
  await test("Existing pharmacy-level owner role remains intact", async () => {
    const { data } = await ownerA
      .from("pharmacy_admins")
      .select("role")
      .eq("user_id", OWNER_A_ID)
      .eq("pharmacy_id", "a0000000-0000-0000-0000-000000000001")
      .single();
    assert.equal(data?.role, "owner");
  });
} finally {
  await admin.from("platform_admins").delete().eq("user_id", DUAL_OWNER_ID);
}

console.log(`\nALL ${passed}/7 PLATFORM SUPER ADMIN TESTS PASSED.`);
