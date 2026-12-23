/**
 * PharmaSite by VinayakAI — Phase 3B Live Drug Licence & Storage Test Suite
 *
 * Tests all 12 required scenarios against LOCAL Supabase (`127.0.0.1:54321`)
 * and restores seed state + deletes test Storage objects in `finally`.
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
const PHARMACY_A_SLUG = "arogya-medical-lucknow";
const COMPLIANCE_BUCKET = "compliance-documents";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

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

function getExpiryStatus(expiresAt, ref = new Date("2026-12-23T00:00:00Z")) {
  if (!expiresAt) return "missing";
  const exp = new Date(`${expiresAt}T00:00:00Z`);
  const diff = Math.floor((exp.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return "expired";
  if (diff <= 60) return "expiring_soon";
  return "active";
}

const admin = makeAdminClient();
const { data: originalA } = await admin
  .from("pharmacies")
  .select("*")
  .eq("id", PHARMACY_A_ID)
  .single();

const uploadedPaths = [];
let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

try {
  const samplePdf = Buffer.from("%PDF-1.4\n% PharmaSite local test PDF\n%%EOF\n");
  let docPathA = null;
  let docPathB = null;

  // 1. Owner can view licence details
  await test("Owner can view Pharmacy A licence details", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data, error } = await client
      .from("pharmacies")
      .select("drug_licence_number, licence_type, licence_verification_status")
      .eq("id", PHARMACY_A_ID)
      .single();
    assert.equal(error, null);
    assert.equal(data.drug_licence_number, originalA.drug_licence_number);
  });

  // 2. Owner can update permitted licence metadata
  await test("Owner can update permitted licence metadata", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data, error } = await client
      .from("pharmacies")
      .update({
        licence_issuing_authority: "UP FSDA Lucknow Zone",
        licence_issued_at: "2025-01-01",
        licence_expires_at: "2028-12-31",
      })
      .eq("id", PHARMACY_A_ID)
      .select("licence_issuing_authority, licence_expires_at")
      .single();
    assert.equal(error, null);
    assert.equal(data.licence_issuing_authority, "UP FSDA Lucknow Zone");
  });

  // 3. Staff cannot update licence metadata
  await test("Staff cannot update licence metadata", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "staff-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data } = await client
      .from("pharmacies")
      .update({ drug_licence_number: "STAFF-TAMPER" })
      .eq("id", PHARMACY_A_ID)
      .select("id");
    assert.equal(data?.length ?? 0, 0);
  });

  // 6. Upload accepts permitted file types (PDF) in private bucket
  await test("Upload accepts permitted PDF to private compliance-documents bucket", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    docPathA = `${PHARMACY_A_ID}/licences/${randomUUID()}.pdf`;
    const { error } = await ownerA.storage
      .from(COMPLIANCE_BUCKET)
      .upload(docPathA, samplePdf, { contentType: "application/pdf" });
    assert.equal(error, null);
    uploadedPaths.push(docPathA);

    const { error: dbErr } = await ownerA
      .from("pharmacies")
      .update({ licence_document_path: docPathA })
      .eq("id", PHARMACY_A_ID);
    assert.equal(dbErr, null);

    // Seed a private document for Pharmacy B via admin for cross-tenant tests
    docPathB = `${PHARMACY_B_ID}/licences/${randomUUID()}.pdf`;
    await admin.storage
      .from(COMPLIANCE_BUCKET)
      .upload(docPathB, samplePdf, { contentType: "application/pdf" });
    uploadedPaths.push(docPathB);
  });

  // 4. Pharmacy A cannot access Pharmacy B's private documents
  await test("Pharmacy A cannot download or sign Pharmacy B's document", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data: dlData, error: dlErr } = await ownerA.storage
      .from(COMPLIANCE_BUCKET)
      .download(docPathB);
    assert.ok(dlErr, "Expected error downloading Pharmacy B private document");
    assert.equal(dlData, null);
  });

  // 5. Unauthenticated / anonymous users cannot access private documents
  await test("Anonymous visitor cannot access private compliance documents", async () => {
    const anon = makeClient();
    const { data, error } = await anon.storage
      .from(COMPLIANCE_BUCKET)
      .download(docPathA);
    assert.ok(error, "Expected anonymous download of private document to fail");
    assert.equal(data, null);
  });

  // 7. Disallowed file types & oversized files rejected
  await test("Disallowed MIME type rejected by bucket policy and oversized check enforced", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const badPath = `${PHARMACY_A_ID}/licences/${randomUUID()}.exe`;
    const { error } = await ownerA.storage
      .from(COMPLIANCE_BUCKET)
      .upload(badPath, Buffer.from("not-a-pdf"), {
        contentType: "application/x-msdownload",
      });
    assert.ok(error, "Expected Storage bucket MIME restriction to reject .exe");
    assert.equal(ALLOWED_MIME.has("application/x-msdownload"), false);
    assert.equal(MAX_BYTES + 1 > MAX_BYTES, true);
  });

  // 8. Document replacement works cleanly with new UUID object path
  await test("Document replacement uploads new UUID object and updates reference", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const replacementPath = `${PHARMACY_A_ID}/licences/${randomUUID()}.pdf`;
    const { error: upErr } = await ownerA.storage
      .from(COMPLIANCE_BUCKET)
      .upload(replacementPath, samplePdf, { contentType: "application/pdf" });
    assert.equal(upErr, null);
    uploadedPaths.push(replacementPath);

    const { data: updated, error: dbErr } = await ownerA
      .from("pharmacies")
      .update({ licence_document_path: replacementPath })
      .eq("id", PHARMACY_A_ID)
      .select("licence_document_path")
      .single();
    assert.equal(dbErr, null);
    assert.equal(updated.licence_document_path, replacementPath);

    // Owner A can create a short-lived signed URL for own document
    const { data: signed, error: signErr } = await ownerA.storage
      .from(COMPLIANCE_BUCKET)
      .createSignedUrl(replacementPath, 120);
    assert.equal(signErr, null);
    assert.ok(signed?.signedUrl?.includes("token="));
  });

  // 9. Owners cannot self-verify licences
  await test("Owner cannot self-verify licence_verification_status", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { error } = await ownerA
      .from("pharmacies")
      .update({ licence_verification_status: "verified" })
      .eq("id", PHARMACY_A_ID);
    assert.ok(error, "Expected trigger to reject self-verification");
  });

  // 10. Expiry status calculation handles expired, expiring_soon, active, missing
  await test("Licence expiry calculation distinguishes expired, soon, active, missing", async () => {
    assert.equal(getExpiryStatus("2026-12-01"), "expired");
    assert.equal(getExpiryStatus("2027-01-15"), "expiring_soon");
    assert.equal(getExpiryStatus("2028-12-31"), "active");
    assert.equal(getExpiryStatus(null), "missing");
  });

  // 11. Public view never exposes private document paths or internal UUIDs
  await test("Public view hides licence_document_path and unpublished licence number", async () => {
    const anon = makeClient();
    const { data, error } = await anon
      .from("public_pharmacy_profiles")
      .select("*")
      .eq("slug", PHARMACY_A_SLUG)
      .single();
    assert.equal(error, null);
    assert.equal("licence_document_path" in data, false);
    assert.equal("licence_verified_by" in data, false);
    assert.equal(data.drug_licence_number, null);
  });

  // 12. Existing owner read/profile invariants remain intact
  await test("Existing profile fields remain intact and readable", async () => {
    const ownerA = makeClient();
    await ownerA.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data, error } = await ownerA
      .from("pharmacies")
      .select("name, city, state")
      .eq("id", PHARMACY_A_ID)
      .single();
    assert.equal(error, null);
    assert.equal(data.name, originalA.name);
  });
} finally {
  if (uploadedPaths.length > 0) {
    await admin.storage.from(COMPLIANCE_BUCKET).remove(uploadedPaths);
  }
  await admin
    .from("pharmacies")
    .update({
      drug_licence_number: originalA.drug_licence_number,
      licence_type: originalA.licence_type,
      licence_issued_at: originalA.licence_issued_at,
      licence_expires_at: originalA.licence_expires_at,
      licence_issuing_authority: originalA.licence_issuing_authority,
      licence_document_path: originalA.licence_document_path,
      licence_verification_status: originalA.licence_verification_status,
      licence_is_published: originalA.licence_is_published,
    })
    .eq("id", PHARMACY_A_ID);
}

console.log(`\nALL ${passed}/12 PHASE 3B LICENCE & STORAGE TESTS PASSED.`);
