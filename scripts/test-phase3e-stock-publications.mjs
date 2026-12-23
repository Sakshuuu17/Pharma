/**
 * PharmaSite by VinayakAI — Phase 3E Live Weekly Stock Publication Test Suite
 *
 * Run strictly against LOCAL Supabase:
 *   node --env-file=.env.local scripts/test-phase3e-stock-publications.mjs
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
  throw new Error("Refusing to run local stock publication tests against a non-local URL.");
}

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";

function makeClient() {
  return createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const createdPubIds = [];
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
  await ownerA.auth.signInWithPassword({ email: "owner-a@pharmasite.local", password: FIXTURE_PASSWORD });

  const staffA = makeClient();
  await staffA.auth.signInWithPassword({ email: "staff-a@pharmasite.local", password: FIXTURE_PASSWORD });

  const anon = makeClient();

  // Seed test medicines + batches for snapshot tests
  const { data: mIn } = await ownerA
    .from("medicines")
    .insert({ pharmacy_id: PHARMACY_A_ID, name: "Pub In Stock Med", reorder_threshold: 10, is_active: true, is_published: true })
    .select("id")
    .single();
  const { data: mLim } = await ownerA
    .from("medicines")
    .insert({ pharmacy_id: PHARMACY_A_ID, name: "Pub Limited Med", reorder_threshold: 20, is_active: true, is_published: true })
    .select("id")
    .single();
  const { data: mExp } = await ownerA
    .from("medicines")
    .insert({ pharmacy_id: PHARMACY_A_ID, name: "Pub Expired Only Med", reorder_threshold: 5, is_active: true, is_published: true })
    .select("id")
    .single();
  const { data: mPriv } = await ownerA
    .from("medicines")
    .insert({ pharmacy_id: PHARMACY_A_ID, name: "Unapproved Private Med", is_active: true, is_published: false })
    .select("id")
    .single();
  createdMedIds.push(mIn.id, mLim.id, mExp.id, mPriv.id);

  const { data: bRows } = await ownerA
    .from("medicine_batches")
    .insert([
      { pharmacy_id: PHARMACY_A_ID, medicine_id: mIn.id, batch_number: "IN-1", expiry_date: "2028-01-01", quantity: 50, is_active: true },
      { pharmacy_id: PHARMACY_A_ID, medicine_id: mLim.id, batch_number: "LIM-1", expiry_date: "2028-01-01", quantity: 10, is_active: true },
      { pharmacy_id: PHARMACY_A_ID, medicine_id: mExp.id, batch_number: "EXP-1", expiry_date: "2024-01-01", quantity: 100, is_active: true },
      { pharmacy_id: PHARMACY_A_ID, medicine_id: mExp.id, batch_number: "INACT-1", expiry_date: "2028-01-01", quantity: 100, is_active: false },
    ])
    .select("id");
  createdBatchIds.push(...(bRows ?? []).map((b) => b.id));

  let pub1Id = null;
  let pub2Id = null;

  // 1. Draft creation computes safe server-side snapshot (excludes private meds & exact qty/batches/thresholds)
  await test("Draft snapshot computes safe availability bands and hides internal data", async () => {
    const { data, error } = await ownerA.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_A_ID,
      p_title: "Week 1 Draft Snapshot",
      p_summary: "Initial weekly draft",
      p_publish: false,
    });
    assert.equal(error, null);
    pub1Id = data.id;
    createdPubIds.push(pub1Id);
    assert.equal(data.status, "draft");

    const byId = new Map(data.snapshot_data.map((i) => [i.medicine_id, i]));
    assert.equal(byId.get(mIn.id).availability_status, "in_stock");
    assert.equal(byId.get(mLim.id).availability_status, "limited_stock");
    assert.equal(byId.get(mExp.id).availability_status, "out_of_stock");
    assert.equal(byId.has(mPriv.id), false, "Unapproved medicine must be excluded");

    const sample = byId.get(mIn.id);
    assert.equal("available_qty" in sample, false);
    assert.equal("quantity" in sample, false);
    assert.equal("reorder_threshold" in sample, false);
    assert.equal("batch_number" in sample, false);

    // Draft must NOT appear in public view
    const { data: pubView } = await anon.from("public_stock_publications").select("id").eq("id", pub1Id);
    assert.equal(pubView?.length ?? 0, 0);
  });

  // 2. Staff can view status but cannot create, publish, or unpublish
  await test("Staff can read status but cannot create, publish, or unpublish", async () => {
    const { data: visible } = await staffA.from("stock_publications").select("id").eq("id", pub1Id);
    assert.equal(visible?.length, 1);

    const { error: createErr } = await staffA.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_A_ID,
      p_title: "Staff Attempt",
      p_publish: true,
    });
    assert.ok(createErr);

    const { error: pubErr } = await staffA.rpc("set_stock_publication_status", {
      target_publication_id: pub1Id,
      target_status: "published",
    });
    assert.ok(pubErr);
  });

  // 3. Cross-tenant isolation: ownerA cannot create snapshot for Pharmacy B
  await test("Owner A cannot publish stock snapshot for Pharmacy B", async () => {
    const { error } = await ownerA.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_B_ID,
      p_title: "Cross-tenant attempt",
      p_publish: true,
    });
    assert.ok(error);
  });

  // 4. Publishing makes snapshot visible publicly & immutable after later inventory edits
  await test("Published snapshot is visible publicly and stays immutable after inventory change", async () => {
    const { data, error } = await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: pub1Id,
      target_status: "published",
    });
    assert.equal(error, null);
    assert.equal(data.status, "published");

    // Mutate medicine batch quantity to 0 AFTER publishing
    await ownerA.from("medicine_batches").update({ quantity: 0 }).eq("medicine_id", mIn.id);

    // Public view must still reflect frozen snapshot ('in_stock')
    const { data: pubRow } = await anon
      .from("public_stock_publications")
      .select("id, snapshot_data")
      .eq("id", pub1Id)
      .single();
    const item = pubRow.snapshot_data.find((i) => i.medicine_id === mIn.id);
    assert.equal(item.availability_status, "in_stock");

    // Direct mutation of snapshot_data on published record must fail
    const { error: mutateErr } = await ownerA
      .from("stock_publications")
      .update({ title: "Tampered Title" })
      .eq("id", pub1Id);
    assert.ok(mutateErr, "Expected trigger to reject mutating published snapshot");
  });

  // 5. Concurrent publish attempts result in strictly ONE published snapshot
  await test("Concurrent publish attempts leave exactly one published snapshot", async () => {
    const [r1, r2] = await Promise.all([
      ownerA.rpc("create_and_publish_stock_snapshot", {
        target_pharmacy_id: PHARMACY_A_ID,
        p_title: "Concurrent Snapshot A",
        p_publish: true,
      }),
      ownerA.rpc("create_and_publish_stock_snapshot", {
        target_pharmacy_id: PHARMACY_A_ID,
        p_title: "Concurrent Snapshot B",
        p_publish: true,
      }),
    ]);
    assert.equal(r1.error, null);
    assert.equal(r2.error, null);
    pub2Id = r2.data.id;
    createdPubIds.push(r1.data.id, r2.data.id);

    const { data: published } = await anon
      .from("public_stock_publications")
      .select("id")
      .eq("pharmacy_id", PHARMACY_A_ID);
    assert.equal(published?.length, 1, "At most one published snapshot may be visible publicly");
    pub2Id = published[0].id;
  });

  // 6. Unpublishing removes snapshot immediately from public view
  await test("Unpublishing hides snapshot immediately from public view", async () => {
    const { data, error } = await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: pub2Id,
      target_status: "archived",
    });
    assert.equal(error, null);
    assert.equal(data.status, "archived");

    const { data: pubView } = await anon
      .from("public_stock_publications")
      .select("id")
      .eq("pharmacy_id", PHARMACY_A_ID);
    assert.equal(pubView?.length ?? 0, 0);
  });

  // 7. Direct INSERT/UPDATE on stock_publications blocked for authenticated
  await test("Direct authenticated INSERT/UPDATE on stock_publications rejected (42501)", async () => {
    const { error: insErr } = await ownerA.from("stock_publications").insert({
      pharmacy_id: PHARMACY_A_ID,
      title: "Forged Direct Insert",
      snapshot_data: [{ name: "Fake Med", quantity: 999 }],
      item_count: 1,
      status: "published",
    });
    assert.ok(insErr, "Expected permission denied for direct INSERT");
    assert.equal(insErr.code, "42501");

    const { error: updErr } = await ownerA
      .from("stock_publications")
      .update({ title: "Forged Direct Update" })
      .eq("id", pub1Id);
    assert.ok(updErr, "Expected permission denied for direct UPDATE");
    assert.equal(updErr.code, "42501");
  });

  // 8. Irreversible status transitions enforced
  await test("Irreversible transitions (published->draft, archived->published, archived->draft) rejected", async () => {
    // pub1Id was auto-archived by concurrent publish test
    const { error: a2p } = await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: pub1Id,
      target_status: "published",
    });
    assert.ok(a2p, "Expected archived->published to be rejected");

    const { error: a2d } = await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: pub1Id,
      target_status: "draft",
    });
    assert.ok(a2d, "Expected archived->draft to be rejected");

    // Create a fresh published snapshot and verify published->draft is rejected
    const { data: pubFresh } = await ownerA.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_A_ID,
      p_title: "Transition Check",
      p_publish: true,
    });
    createdPubIds.push(pubFresh.id);

    const { error: p2d } = await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: pubFresh.id,
      target_status: "draft",
    });
    assert.ok(p2d, "Expected published->draft to be rejected");
  });

  // 9. Anonymous RPC calls rejected
  await test("Anonymous users cannot invoke stock publication RPCs", async () => {
    const { error: e1 } = await anon.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_A_ID,
      p_title: "Anon Attack",
      p_publish: true,
    });
    assert.ok(e1);
    assert.equal(e1.code, "42501");

    const { error: e2 } = await anon.rpc("set_stock_publication_status", {
      target_publication_id: pub1Id,
      target_status: "archived",
    });
    assert.ok(e2);
    assert.equal(e2.code, "42501");
  });

  // 10. Inactive medicine cannot be marked is_published=true via direct PostgREST
  await test("Inactive medicine cannot be marked is_published=true via direct API", async () => {
    const { data: inactMed } = await ownerA
      .from("medicines")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        name: "Inactive Test Med",
        is_active: false,
        is_published: false,
      })
      .select("id")
      .single();
    createdMedIds.push(inactMed.id);

    const { error } = await ownerA
      .from("medicines")
      .update({ is_published: true })
      .eq("id", inactMed.id);
    assert.ok(error, "Expected trigger to block approving inactive medicine");
  });

  // 11. Atomic audit logs verified in DB from RPC transactions
  await test("Atomic audit_logs entries recorded automatically by RPCs", async () => {
    const { data: logs, error } = await ownerA
      .from("audit_logs")
      .select("action, entity_id")
      .eq("pharmacy_id", PHARMACY_A_ID)
      .eq("entity_type", "stock_publication")
      .in("entity_id", createdPubIds);

    assert.equal(error, null);
    const actions = new Set((logs ?? []).map((l) => l.action));
    assert.equal(actions.has("STOCK_PUBLICATION_CREATED"), true);
    assert.equal(actions.has("STOCK_PUBLICATION_PUBLISHED"), true);
    assert.equal(actions.has("STOCK_PUBLICATION_AUTO_ARCHIVED"), true);
    assert.equal(actions.has("STOCK_PUBLICATION_UNPUBLISHED"), true);
  });
} finally {
  if (createdPubIds.length > 0) {
    await admin.from("stock_publications").delete().in("id", createdPubIds);
  }
  if (createdBatchIds.length > 0) {
    await admin.from("medicine_batches").delete().in("id", createdBatchIds);
  }
  if (createdMedIds.length > 0) {
    await admin.from("medicines").delete().in("id", createdMedIds);
  }
}

console.log(`\nALL ${passed}/7 PHASE 3E WEEKLY STOCK PUBLICATION TESTS PASSED.`);
