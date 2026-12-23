/**
 * PharmaSite by VinayakAI — Phase 3F Live Public Storefront Test Suite
 *
 * Run strictly against LOCAL Supabase:
 *   node --env-file=.env.local scripts/test-phase3f-storefront.mjs
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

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
  throw new Error("Refusing to run local storefront tests against a non-local URL.");
}

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_A_SLUG = "arogya-medical-lucknow";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";

const snapshotItemSchema = z.object({
  medicine_id: z.string().min(1),
  name: z.string().trim().min(1),
  generic_name: z.string().trim().nullable().optional(),
  strength: z.string().trim().nullable().optional(),
  dosage_form: z.string().trim().nullable().optional(),
  pack_size: z.string().trim().nullable().optional(),
  category: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  mrp_inr: z.number().nonnegative().nullable().optional(),
  availability_status: z.enum(["in_stock", "limited_stock", "out_of_stock"]),
});

function buildWhatsAppUrl(phone, name) {
  if (!phone) return null;
  const compact = phone.trim().replace(/[\s\-()]/g, "");
  let digits = null;
  if (/^\+91[6-9]\d{9}$/.test(compact)) digits = compact.slice(1);
  else if (/^91[6-9]\d{9}$/.test(compact)) digits = compact;
  else if (/^0[6-9]\d{9}$/.test(compact)) digits = `91${compact.slice(1)}`;
  else if (/^[6-9]\d{9}$/.test(compact)) digits = `91${compact}`;
  else if (!compact.startsWith("+91") && /^\+[1-9]\d{7,14}$/.test(compact)) digits = compact.slice(1);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(name)}`;
}

const anon = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ownerA = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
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
  await ownerA.auth.signInWithPassword({
    email: "owner-a@pharmasite.local",
    password: FIXTURE_PASSWORD,
  });

  // 1. Public-safe profile view returns approved fields only
  await test("Public storefront view excludes private columns", async () => {
    const { data, error } = await anon
      .from("public_pharmacy_profiles")
      .select("*")
      .eq("slug", PHARMACY_A_SLUG)
      .single();
    assert.equal(error, null);
    assert.equal("licence_document_path" in data, false);
    assert.equal("licence_verified_by" in data, false);
    assert.equal("published_by" in data, false);
    assert.equal("opening_hours" in data, true);
  });

  // 2. Published snapshot fields are public-safe; drafts & archived excluded
  await test("Only published snapshot appears publicly with no internal fields", async () => {
    const { data: med } = await ownerA
      .from("medicines")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        name: "Storefront Paracetamol",
        generic_name: "Paracetamol",
        strength: "500 mg",
        dosage_form: "Tablet",
        category: "Analgesic",
        reorder_threshold: 5,
        is_active: true,
        is_published: true,
      })
      .select("id")
      .single();
    createdMedIds.push(med.id);

    const { data: batch } = await ownerA
      .from("medicine_batches")
      .insert({
        pharmacy_id: PHARMACY_A_ID,
        medicine_id: med.id,
        batch_number: "SF-B1",
        expiry_date: "2028-06-01",
        quantity: 25,
      })
      .select("id")
      .single();
    createdBatchIds.push(batch.id);

    // Create draft -> must NOT be visible
    const { data: draft } = await ownerA.rpc("create_and_publish_stock_snapshot", {
      target_pharmacy_id: PHARMACY_A_ID,
      p_title: "Storefront Draft",
      p_publish: false,
    });
    createdPubIds.push(draft.id);

    const { data: draftPub } = await anon
      .from("public_stock_publications")
      .select("id")
      .eq("id", draft.id);
    assert.equal(draftPub?.length ?? 0, 0);

    // Publish -> visible with safe fields only
    await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: draft.id,
      target_status: "published",
    });

    const { data: live } = await anon
      .from("public_stock_publications")
      .select("id, effective_from, published_at, snapshot_data")
      .eq("pharmacy_id", PHARMACY_A_ID)
      .single();

    assert.equal(live.id, draft.id);
    assert.ok(live.effective_from);
    assert.ok(live.published_at);

    const item = live.snapshot_data.find((i) => i.medicine_id === med.id);
    assert.equal(snapshotItemSchema.safeParse(item).success, true);
    assert.equal("quantity" in item, false);
    assert.equal("batch_number" in item, false);
    assert.equal("reorder_threshold" in item, false);

    // Cross-tenant: Pharmacy B sees 0 of Pharmacy A's snapshot
    const { data: bView } = await anon
      .from("public_stock_publications")
      .select("id")
      .eq("pharmacy_id", PHARMACY_B_ID);
    assert.equal(bView?.length ?? 0, 0);

    // Archive -> disappears immediately
    await ownerA.rpc("set_stock_publication_status", {
      target_publication_id: draft.id,
      target_status: "archived",
    });
    const { data: afterArch } = await anon
      .from("public_stock_publications")
      .select("id")
      .eq("id", draft.id);
    assert.equal(afterArch?.length ?? 0, 0);
  });

  // 3. Inactive pharmacy excluded from public view (tested via local psql tx so zero mutation persists)
  await test("Inactive pharmacy returns 0 rows from public_pharmacy_profiles", async () => {
    const out = execFileSync(
      "docker",
      [
        "exec",
        "-i",
        "supabase_db_Pharma_Site",
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-t",
        "-A",
      ],
      {
        input: `
BEGIN;
UPDATE public.pharmacies SET is_active = false WHERE id = '${PHARMACY_A_ID}';
SET LOCAL ROLE anon;
SELECT count(*) FROM public.public_pharmacy_profiles WHERE slug = '${PHARMACY_A_SLUG}';
ROLLBACK;
`,
        encoding: "utf8",
      }
    );
    const lines = out.trim().split(/\r?\n/).filter(Boolean);
    const count = Number(lines.find((l) => /^\d+$/.test(l)) ?? "-1");
    assert.equal(count, 0, "Inactive pharmacy must return 0 rows for anon");
  });

  // 4. Unknown slug returns 0 rows (triggers notFound() in page.tsx)
  await test("Unknown pharmacy slug returns 0 rows", async () => {
    const { data } = await anon
      .from("public_pharmacy_profiles")
      .select("id")
      .eq("slug", "nonexistent-pharmacy-slug-xyz");
    assert.equal(data?.length ?? 0, 0);
  });

  // 5. WhatsApp phone validation rejects landlines/invalid numbers, allows valid mobiles
  await test("WhatsApp URL validator rejects landlines & malformed inputs", async () => {
    assert.equal(buildWhatsAppUrl(null, "Test"), null);
    assert.equal(buildWhatsAppUrl("abc-123", "Test"), null);
    assert.equal(buildWhatsAppUrl("0522 400 1001", "Test"), null); // Lucknow landline
    assert.equal(buildWhatsAppUrl("+91 522 400 1001", "Test"), null); // Landline w/ +91
    assert.ok(buildWhatsAppUrl("+91 98765 43210", "Test")?.startsWith("https://wa.me/919876543210?text="));
    assert.ok(buildWhatsAppUrl("9876543210", "Test")?.startsWith("https://wa.me/919876543210?text="));
  });

  // 6. Malformed snapshot entries rejected safely by Zod allow-list
  await test("Malformed snapshot JSON entries filtered out safely", async () => {
    assert.equal(snapshotItemSchema.safeParse(null).success, false);
    assert.equal(snapshotItemSchema.safeParse({ name: "No ID" }).success, false);
    assert.equal(
      snapshotItemSchema.safeParse({
        medicine_id: "m1",
        name: "Bad Status",
        availability_status: "secret_status",
      }).success,
      false
    );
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

console.log(`\nALL ${passed}/6 PHASE 3F STOREFRONT & DISCOVERY TESTS PASSED.`);
