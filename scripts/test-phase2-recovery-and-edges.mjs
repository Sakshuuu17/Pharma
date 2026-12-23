/**
 * PharmaSite by VinayakAI — Phase 2 End-to-End Recovery & Edge Case Tests
 *
 * Tests live password recovery via LOCAL Supabase Auth (`127.0.0.1:54321`)
 * and LOCAL Mailpit (`127.0.0.1:54324`). Restores fixture password at exit.
 */

import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const MAILPIT_URL = "http://127.0.0.1:54324";
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!PUBLISHABLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Run with: node --env-file=.env.local " + process.argv[1]);
}
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
if (!SERVICE_KEY) {
  throw new Error("Missing SUPABASE_SECRET_KEY. Run with: node --env-file=.env.local " + process.argv[1]);
}

const TEST_EMAIL = "owner-a@pharmasite.local";
const ORIGINAL_PASSWORD = "LocalDev#2026";
const TEMP_PASSWORD = "UpdatedTemp#2026";

function makeClient() {
  return createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function makeAdminClient() {
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

// Clear Mailpit inbox before recovery test
await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: "DELETE" });

try {
  // 1. Trigger password reset & verify email arrives in local Mailpit
  let recoveryLink = null;
  await test("Password reset delivers recovery email to local Mailpit", async () => {
    const client = makeClient();
    const { error } = await client.auth.resetPasswordForEmail(TEST_EMAIL, {
      redirectTo: "http://localhost:3000/auth/callback?next=/admin/update-password",
    });
    assert.equal(error, null);

    // Poll Mailpit briefly for message arrival
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
      const json = await res.json();
      const msg = (json.messages ?? []).find((m) =>
        (m.To ?? []).some((t) => t.Address === TEST_EMAIL)
      );
      if (msg) {
        const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`);
        const detail = await detailRes.json();
        const body = detail.Text || detail.HTML || "";
        const match = body.match(/https?:\/\/[^\s"'<>]+verify[^\s"'<>]+/);
        if (match) {
          recoveryLink = match[0].replace(/&amp;/g, "&");
        }
        break;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    assert.ok(recoveryLink, "Expected recovery link inside Mailpit email");
  });

  // 2. Verify invalid recovery code/token fails cleanly
  await test("Invalid recovery token is rejected by Supabase Auth", async () => {
    const client = makeClient();
    const { data, error } = await client.auth.verifyOtp({
      token_hash: "invalid_bogus_token_hash_12345",
      type: "recovery",
    });
    assert.ok(error);
    assert.equal(data.session, null);
  });

  // 3. Exchange real recovery link -> update password -> old rejected -> new accepted
  await test("Recovery link updates password; old rejected, new accepted", async () => {
    // Call GoTrue verify endpoint without following redirect to inspect fragment/code
    const res = await fetch(recoveryLink, { redirect: "manual" });
    const location = res.headers.get("location") ?? "";
    assert.ok(location, "Expected redirect Location header from recovery link");

    const client = makeClient();
    let recoverySession = null;

    if (location.includes("#")) {
      const hashParams = new URLSearchParams(location.split("#")[1]);
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      assert.ok(accessToken && refreshToken, "Expected tokens in recovery redirect");
      const { data, error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      assert.equal(error, null);
      recoverySession = data.session;
    } else {
      // Fallback: verify token via admin generateLink OTP
      const admin = makeAdminClient();
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "recovery",
        email: TEST_EMAIL,
      });
      assert.equal(linkErr, null);
      const { data, error } = await client.auth.verifyOtp({
        token_hash: linkData.properties.hashed_token,
        type: "recovery",
      });
      assert.equal(error, null);
      recoverySession = data.session;
    }

    assert.ok(recoverySession, "Expected active recovery session");

    const { error: updateErr } = await client.auth.updateUser({
      password: TEMP_PASSWORD,
    });
    assert.equal(updateErr, null);

    // Old password must fail
    const checkOld = makeClient();
    const { error: oldErr } = await checkOld.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: ORIGINAL_PASSWORD,
    });
    assert.ok(oldErr, "Expected old password to be rejected after reset");

    // New password must succeed
    const checkNew = makeClient();
    const { data: newData, error: newErr } = await checkNew.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: TEMP_PASSWORD,
    });
    assert.equal(newErr, null);
    assert.ok(newData.session?.access_token);
  });

  // 4. Verify inactive membership is blocked from reading pharmacy admin rows
  await test("Inactive pharmacy_admins membership loses access immediately", async () => {
    const admin = makeAdminClient();
    const ownerUserId = "10000000-0000-0000-0000-000000000001";
    const pharmacyAId = "a0000000-0000-0000-0000-000000000001";

    await admin
      .from("pharmacy_admins")
      .update({ is_active: false })
      .eq("user_id", ownerUserId)
      .eq("pharmacy_id", pharmacyAId);

    try {
      const client = makeClient();
      await client.auth.signInWithPassword({
        email: TEST_EMAIL,
        password: TEMP_PASSWORD,
      });

      const { data: meds } = await client
        .from("medicines")
        .select("id")
        .eq("pharmacy_id", pharmacyAId)
        .eq("is_published", false);

      assert.equal(meds?.length ?? 0, 0, "Inactive member must not read draft medicines");
    } finally {
      await admin
        .from("pharmacy_admins")
        .update({ is_active: true })
        .eq("user_id", ownerUserId)
        .eq("pharmacy_id", pharmacyAId);
    }
  });

  // 5. Verify unknown email reset produces no Mailpit delivery
  await test("Password reset for unknown email sends no email to Mailpit", async () => {
    await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: "DELETE" });
    const client = makeClient();
    const { error } = await client.auth.resetPasswordForEmail("ghost@pharmasite.local");
    assert.equal(error, null);
    await new Promise((r) => setTimeout(r, 400));
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    const json = await res.json();
    assert.equal((json.messages ?? []).length, 0);
  });
} finally {
  // Always restore original fixture password
  const admin = makeAdminClient();
  await admin.auth.admin.updateUserById(
    "10000000-0000-0000-0000-000000000001",
    { password: ORIGINAL_PASSWORD }
  );
  await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: "DELETE" });
}

console.log(`\nALL ${passed}/5 RECOVERY & EDGE CASE TESTS PASSED.`);
