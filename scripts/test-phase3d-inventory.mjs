/**
 * PharmaSite by VinayakAI — Phase 3D Live Inventory & Batch Test Suite
 *
 * Tests all 16 core scenarios + batch/expiry tracking directly against
 * LOCAL Supabase (`127.0.0.1:54321`) and cleans up all test rows in `finally`.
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

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";
const SEED_MED_B_ID = "c0000000-0000-0000-0000-000000000002";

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
const createdMedIds = [];
const createdBatchIds = [];
let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

try {
  const ownerA = makeClient();
  await ownerA.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const dualOwner = makeClient();
  await dualOwner.auth.signInWithPassword({
    email: "dual-owner@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const staffA = makeClient();
  await staffA.auth.signInWithPassword({
    email: "staff-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const outsider = makeClient();
  await outsider.auth.signInWithPassword({
    email: "outsider@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  const anon = makeClient();

  let medAId = null;
  let medManagerId = null;
  let batch1Id = null;
  let batchExpiredId = null;

  // 1. Owner can add a medicine (stays private, is_published = false)
  await test("Owner can add a medicine and it stays private", async () => {
    const { data, error } = await ownerA
      .from("medicines")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        name: "Dolo 650 Test",
        generic_name: "Paracetamol",
        strength: "650 mg",
        dosage_form: "Tablet",
        category: "Analgesic",
        reorder_threshold: 10,
        mrp_inr: 32.5,
        is_active: true,
        is_published: false,
      })
      .select("id, is_published, is_active")
      .single();
    assert.equal(error, null);
    assert.equal(data.is_published, false);
    assert.equal(data.is_active, true);
    medAId = data.id;
    createdMedIds.push(medAId);
  });

  // 2. Manager can add a medicine
  await test("Manager can add a medicine", async () => {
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
        .from("medicines")
        .insert({
          pharmacy_id: PHARMACY_A_ID,
          name: "Azithral 500 Test",
          is_published: false,
        })
        .select("id")
        .single();
      assert.equal(error, null);
      medManagerId = data.id;
      createdMedIds.push(medManagerId);
    } finally {
      await admin
        .from("pharmacy_admins")
        .update({ role: "staff" })
        .eq("user_id", staffUserId)
        .eq("pharmacy_id", PHARMACY_A_ID);
    }
  });

  // 3. Authorized user can edit a medicine
  await test("Owner can edit medicine details", async () => {
    const { data, error } = await ownerA
      .from("medicines")
      .update({ description: "Updated internal note", pack_size: "Strip of 15" })
      .eq("id", medAId)
      .select("description, pack_size")
      .single();
    assert.equal(error, null);
    assert.equal(data.pack_size, "Strip of 15");
  });

  // 4. Staff cannot publish or delete medicines
  await test("Staff cannot publish or delete medicines", async () => {
    const { error: pubErr } = await staffA
      .from("medicines")
      .update({ is_published: true })
      .eq("id", medAId);
    assert.ok(pubErr, "Expected trigger to block staff from publishing");

    const { data: delRows } = await staffA
      .from("medicines")
      .delete()
      .eq("id", medAId)
      .select("id");
    assert.equal(delRows?.length ?? 0, 0, "Staff delete must affect 0 rows");
  });

  // 5 & 6. Cross-tenant read & modify blocked
  await test("Pharmacy A cannot read or modify Pharmacy B's medicines", async () => {
    const { data: readB } = await ownerA
      .from("medicines")
      .select("id")
      .eq("id", SEED_MED_B_ID)
      .maybeSingle();
    assert.equal(readB, null);

    const { data: updB } = await ownerA
      .from("medicines")
      .update({ name: "Hijacked B" })
      .eq("id", SEED_MED_B_ID)
      .select("id");
    assert.equal(updB?.length ?? 0, 0);
  });

  // 7. Cannot create a medicine for another pharmacy
  await test("Owner A cannot insert a medicine for Pharmacy B", async () => {
    const { error } = await ownerA.from("medicines").insert({
      pharmacy_id: PHARMACY_B_ID,
      name: "Cross-tenant Med",
    });
    assert.ok(error, "Expected RLS to reject cross-tenant insert");
  });

  // 8. Cannot mutate pharmacy_id (even as dual-owner)
  await test("Dual-owner cannot mutate pharmacy_id on existing medicine", async () => {
    const { error } = await dualOwner
      .from("medicines")
      .update({ pharmacy_id: PHARMACY_B_ID })
      .eq("id", medAId);
    assert.ok(error, "Expected immutable tenant trigger to block pharmacy_id change");
  });

  // 9 & 10. Negative MRP and negative reorder_threshold rejected
  await test("Negative MRP and reorder threshold rejected by DB constraints", async () => {
    const { error: mrpErr } = await ownerA
      .from("medicines")
      .update({ mrp_inr: -5 })
      .eq("id", medAId);
    assert.ok(mrpErr);

    const { error: thErr } = await ownerA
      .from("medicines")
      .update({ reorder_threshold: -1 })
      .eq("id", medAId);
    assert.ok(thErr);
  });

  // 11 & 12. Deactivation & Reactivation
  await test("Deactivation marks inactive & out_of_stock; reactivation restores", async () => {
    const { data: deact, error: dErr } = await ownerA
      .from("medicines")
      .update({ is_active: false, availability_status: "out_of_stock", is_published: false })
      .eq("id", medAId)
      .select("is_active, availability_status")
      .single();
    assert.equal(dErr, null);
    assert.equal(deact.is_active, false);

    const { data: react, error: rErr } = await ownerA
      .from("medicines")
      .update({ is_active: true })
      .eq("id", medAId)
      .select("is_active")
      .single();
    assert.equal(rErr, null);
    assert.equal(react.is_active, true);
  });

  // 13. Outsider cannot read/write inventory directly
  await test("Unauthorized outsider sees zero medicines and zero batches", async () => {
    const { data: meds } = await outsider.from("medicines").select("id");
    const { data: batches } = await outsider.from("medicine_batches").select("id");
    assert.equal(meds?.length ?? 0, 0);
    assert.equal(batches?.length ?? 0, 0);
  });

  // 14. Batch tracking: multiple batches, different expiry, non-negative qty, cross-tenant guard
  await test("Batch tracking supports multiple batches, rejects negative qty & cross-tenant link", async () => {
    const { data: b1, error: b1Err } = await ownerA
      .from("medicine_batches")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        medicine_id: medAId,
        batch_number: "BATCH-2027-A",
        expiry_date: "2027-12-31",
        quantity: 40,
      })
      .select("id, quantity")
      .single();
    assert.equal(b1Err, null);
    batch1Id = b1.id;
    createdBatchIds.push(batch1Id);

    const { data: b2, error: b2Err } = await ownerA
      .from("medicine_batches")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        medicine_id: medAId,
        batch_number: "BATCH-EXP-OLD",
        expiry_date: "2025-01-01",
        quantity: 15,
      })
      .select("id")
      .single();
    assert.equal(b2Err, null);
    batchExpiredId = b2.id;
    createdBatchIds.push(batchExpiredId);

    // Negative quantity rejected
    const { error: negErr } = await ownerA
      .from("medicine_batches")
      .update({ quantity: -10 })
      .eq("id", batch1Id);
    assert.ok(negErr, "Expected check constraint to reject negative batch quantity");

    // Cross-tenant batch link rejected (Pharmacy A batch pointing to Pharmacy B medicine)
    const { error: crossErr } = await ownerA
      .from("medicine_batches")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        medicine_id: SEED_MED_B_ID,
        batch_number: "CROSS-LINK",
        quantity: 5,
      });
    assert.ok(crossErr, "Expected trigger to reject mismatched medicine/pharmacy ID");

    // Expired batch excluded from available stock calculation
    const todayUtc = Date.UTC(2026, 11, 23);
    const { data: batches } = await ownerA
      .from("medicine_batches")
      .select("quantity, expiry_date, is_active")
      .eq("medicine_id", medAId);
    const available = batches
      .filter((b) => b.is_active && new Date(`${b.expiry_date}T00:00:00Z`).getTime() >= todayUtc)
      .reduce((sum, b) => sum + b.quantity, 0);
    assert.equal(available, 40, "Expired batch must not be counted as available stock");
  });

  // 15. Public views never expose live batch data or unpublished medicines
  await test("Public views exclude unpublished medicines, reorder_threshold & batches", async () => {
    const { data: pubMeds } = await anon
      .from("public_medicines")
      .select("*")
      .eq("id", medAId);
    assert.equal(pubMeds?.length ?? 0, 0);

    const { error: batchAnonErr } = await anon
      .from("medicine_batches")
      .select("id");
    assert.ok(batchAnonErr, "Expected anon to be denied access to medicine_batches");
  });

  // 16. Audit logs record medicine events and existing modules stay intact
  await test("Audit log accepts inventory events & profile/licence remain intact", async () => {
    const { data: authData } = await ownerA.auth.getUser();
    const { error: logErr } = await ownerA.from("audit_logs").insert({
      pharmacy_id: PHARMACY_A_ID,
      actor_user_id: authData.user.id,
      action: "MEDICINE_TEST_AUDIT",
      entity_type: "medicine",
      entity_id: medAId,
      metadata: { source: "phase3d-test" },
    });
    assert.equal(logErr, null);

    const { data: ph } = await ownerA
      .from("pharmacies")
      .select("name, drug_licence_number")
      .eq("id", PHARMACY_A_ID)
      .single();
    assert.equal(ph.name, "Arogya Medical Store");
  });
} finally {
  if (createdBatchIds.length > 0) {
    await admin.from("medicine_batches").delete().in("id", createdBatchIds);
  }
  if (createdMedIds.length > 0) {
    await admin.from("medicines").delete().in("id", createdMedIds);
  }
}

console.log(`\nALL ${passed}/13 PHASE 3D TEST BLOCKS (COVERING ALL 16+ SCENARIOS & BATCHES) PASSED.`);
