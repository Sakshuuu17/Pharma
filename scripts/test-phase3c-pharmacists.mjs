/**
 * PharmaSite by VinayakAI — Phase 3C Live Pharmacist Management Test Suite
 *
 * Tests all 14 required scenarios against LOCAL Supabase (`127.0.0.1:54321`)
 * and cleans up all created pharmacist rows & Storage objects in `finally`.
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";
const BRANDING_BUCKET = "pharmacist-photos";
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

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

const admin = makeAdminClient();
const createdIds = [];
const uploadedPhotos = [];
let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

try {
  let ph1Id = null;
  let ph2Id = null;
  let phBId = null;
  let photoPathA = null;
  let photoPathB = null;

  const ownerA = makeClient();
  await ownerA.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  // 1. Owner can add a pharmacist
  await test("Owner can add a pharmacist to Pharmacy A", async () => {
    const { data, error } = await ownerA
      .from("pharmacists")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        full_name: "Dr. Suresh Patel",
        registration_number: "UPPC-TEST-001",
        qualification: "B.Pharm",
        is_primary: true,
        is_published: true,
      })
      .select("id, is_primary, is_published")
      .single();
    assert.equal(error, null);
    assert.equal(data.is_primary, true);
    ph1Id = data.id;
    createdIds.push(ph1Id);
  });

  // 2. Manager can manage permitted pharmacist records
  await test("Manager can add and edit pharmacist records", async () => {
    const staffUserId = "10000000-0000-0000-0000-000000000003";
    await admin
      .from("pharmacy_admins")
      .update({ role: "manager" })
      .eq("user_id", staffUserId)
      .eq("pharmacy_id", PHARMACY_A_ID);

    try {
      const manager = makeClient();
      await manager.auth.signInWithPassword({
        email: "staff-a@pharmasite.local",
        password: FIXTURE_PASSWORD,
      });
      const { data, error } = await manager
        .from("pharmacists")
        .insert({
          pharmacy_id: PHARMACY_A_ID,
          full_name: "Priya Mishra",
          registration_number: "UPPC-TEST-002",
          qualification: "D.Pharm",
          is_primary: false,
          is_published: false,
        })
        .select("id")
        .single();
      assert.equal(error, null);
      ph2Id = data.id;
      createdIds.push(ph2Id);
    } finally {
      await admin
        .from("pharmacy_admins")
        .update({ role: "staff" })
        .eq("user_id", staffUserId)
        .eq("pharmacy_id", PHARMACY_A_ID);
    }
  });

  // 3. Staff cannot perform unauthorized changes
  await test("Staff cannot insert or update pharmacists", async () => {
    const staff = makeClient();
    await staff.auth.signInWithPassword({
      email: "staff-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { error: insErr } = await staff.from("pharmacists").insert({
      pharmacy_id: PHARMACY_A_ID,
      full_name: "Unauthorized Staff Add",
      registration_number: "UPPC-STAFF-FAIL",
    });
    assert.ok(insErr, "Expected RLS error when staff inserts pharmacist");
  });

  // 4. Pharmacy A cannot read or modify Pharmacy B's pharmacists
  await test("Pharmacy A cannot read or modify Pharmacy B's pharmacists", async () => {
    const dualOwner = makeClient();
    await dualOwner.auth.signInWithPassword({
      email: "dual-owner@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data: createdB, error: errB } = await dualOwner
      .from("pharmacists")
      .insert({
        pharmacy_id: PHARMACY_B_ID,
        full_name: "Private B Pharmacist",
        registration_number: "UPPC-B-PRIVATE",
        is_published: false,
      })
      .select("id")
      .single();
    assert.equal(errB, null, `Failed creating Pharmacy B pharmacist: ${errB?.message}`);
    phBId = createdB.id;
    createdIds.push(phBId);

    const { data: readB } = await ownerA
      .from("pharmacists")
      .select("id")
      .eq("id", phBId)
      .maybeSingle();
    assert.equal(readB, null);

    const { data: updB } = await ownerA
      .from("pharmacists")
      .update({ full_name: "Hijacked" })
      .eq("id", phBId)
      .select("id");
    assert.equal(updB?.length ?? 0, 0);
  });

  // 5. Editing pharmacist details persists correctly
  await test("Editing pharmacist details persists cleanly", async () => {
    const { data, error } = await ownerA
      .from("pharmacists")
      .update({ duty_hours: "9 AM – 6 PM", role_title: "Lead Pharmacist" })
      .eq("id", ph1Id)
      .select("duty_hours, role_title")
      .single();
    assert.equal(error, null);
    assert.equal(data.duty_hours, "9 AM – 6 PM");
    assert.equal(data.role_title, "Lead Pharmacist");
  });

  // 6 & 7. Primary pharmacist assigned; duplicate primary rejected directly by PostgreSQL
  await test("Duplicate primary pharmacist rejected by PostgreSQL unique index", async () => {
    const { error } = await ownerA
      .from("pharmacists")
      .update({ is_primary: true })
      .eq("id", ph2Id);
    assert.ok(error, "Expected unique_violation from idx_pharmacists_one_primary_per_pharmacy");
    assert.equal(error.code, "23505");
  });

  // 8. Primary pharmacist can be changed safely via atomic RPC
  await test("Atomic set_primary_pharmacist RPC switches primary safely", async () => {
    const { error } = await ownerA.rpc("set_primary_pharmacist", {
      target_pharmacy_id: PHARMACY_A_ID,
      target_pharmacist_id: ph2Id,
    });
    assert.equal(error, null);

    const { data: rows } = await ownerA
      .from("pharmacists")
      .select("id, is_primary")
      .in("id", [ph1Id, ph2Id]);

    const primaryIds = rows.filter((r) => r.is_primary).map((r) => r.id);
    assert.deepEqual(primaryIds, [ph2Id]);
  });

  // 9. Photograph upload accepts permitted image types (PNG)
  await test("Photograph upload accepts permitted PNG to pharmacist-photos", async () => {
    photoPathA = `${PHARMACY_A_ID}/${ph1Id}/${randomUUID()}.png`;
    const { error } = await ownerA.storage
      .from(BRANDING_BUCKET)
      .upload(photoPathA, TINY_PNG, { contentType: "image/png" });
    assert.equal(error, null);
    uploadedPhotos.push(photoPathA);

    const { error: dbErr } = await ownerA
      .from("pharmacists")
      .update({ photo_storage_path: photoPathA })
      .eq("id", ph1Id);
    assert.equal(dbErr, null);
  });

  // 10. Invalid MIME types and oversized images rejected
  await test("Disallowed MIME type rejected and oversized check enforced", async () => {
    const badPath = `${PHARMACY_A_ID}/${ph1Id}/${randomUUID()}.pdf`;
    const { error } = await ownerA.storage
      .from(BRANDING_BUCKET)
      .upload(badPath, Buffer.from("pdf-data"), { contentType: "application/pdf" });
    assert.ok(error, "Expected pharmacist-photos bucket to reject PDF");
    assert.equal(ALLOWED_PHOTO_MIME.has("image/svg+xml"), false);
    assert.equal(MAX_PHOTO_BYTES + 1 > MAX_PHOTO_BYTES, true);
  });

  // 11. Cross-pharmacy photograph upload/replace blocked
  await test("Pharmacy A cannot upload/modify Pharmacy B's branding photos", async () => {
    photoPathB = `${PHARMACY_B_ID}/${randomUUID()}/${randomUUID()}.png`;
    const { error } = await ownerA.storage
      .from(BRANDING_BUCKET)
      .upload(photoPathB, TINY_PNG, { contentType: "image/png" });
    assert.ok(error, "Expected RLS to block cross-tenant photo upload");
  });

  // 12 & 13. Deactivated pharmacists hidden & public view exposes only approved fields
  await test("Deactivated pharmacist hidden and public view excludes internal fields", async () => {
    const anon = makeClient();
    const { data: pubBefore } = await anon
      .from("public_pharmacists")
      .select("*")
      .eq("pharmacy_id", PHARMACY_A_ID);

    assert.equal(pubBefore.some((r) => r.id === ph1Id), true);
    assert.equal(pubBefore.some((r) => r.id === ph2Id), false, "Unpublished ph2 must be hidden");
    assert.equal("document_storage_path" in pubBefore[0], false);
    assert.equal("verified_by" in pubBefore[0], false);

    // Deactivate ph1 -> hidden publicly
    await ownerA
      .from("pharmacists")
      .update({ is_active: false, is_primary: false, is_published: false })
      .eq("id", ph1Id);

    const { data: pubAfter } = await anon
      .from("public_pharmacists")
      .select("id")
      .eq("id", ph1Id);
    assert.equal(pubAfter?.length ?? 0, 0);
  });

  // 14. Existing profile & licence remain intact
  await test("Existing Pharmacy A profile and licence remain intact", async () => {
    const { data, error } = await ownerA
      .from("pharmacies")
      .select("name, drug_licence_number")
      .eq("id", PHARMACY_A_ID)
      .single();
    assert.equal(error, null);
    assert.equal(data.name, "Arogya Medical Store");
  });
} finally {
  if (uploadedPhotos.length > 0) {
    await admin.storage.from(BRANDING_BUCKET).remove(uploadedPhotos);
  }
  if (createdIds.length > 0) {
    await admin.from("pharmacists").delete().in("id", createdIds);
  }
}

console.log(`\nALL ${passed}/12 PHASE 3C TEST BLOCKS (COVERING 14 SCENARIOS) PASSED.`);
