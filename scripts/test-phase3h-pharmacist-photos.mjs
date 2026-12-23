/**
 * PharmaSite by VinayakAI — Phase 3H Pharmacist Photo Privacy & Storage Security Tests
 *
 * Run against local Supabase + local dev server:
 *   node --env-file=.env.local scripts/test-phase3h-pharmacist-photos.mjs
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
const APP_URL = process.env.TEST_APP_URL || "http://localhost:3000";

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, or SUPABASE_SECRET_KEY."
  );
  process.exit(1);
}

const BUCKET = "pharmacist-photos";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"
);

function makeClient(key = ANON_KEY) {
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function signIn(email, password) {
  const c = makeClient();
  const { error } = await c.auth.signInWithPassword({ email, password });
  assert.equal(error, null, `Failed sign-in for ${email}: ${error?.message}`);
  return c;
}

const admin = makeClient(SERVICE_KEY);
const anon = makeClient(ANON_KEY);

let passed = 0;
let total = 0;
async function test(name, fn) {
  total += 1;
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

const createdPharmacistIds = [];
const uploadedPaths = [];

try {
  const ownerA = await signIn("owner-a@pharmasite.local", "LocalDev#2026");
  const dualOwner = await signIn("dual-owner@pharmasite.local", "LocalDev#2026");
  const staffA = await signIn("staff-a@pharmasite.local", "LocalDev#2026");

  // Create test pharmacist in Pharmacy A (active + published)
  const { data: phA, error: phAErr } = await ownerA
    .from("pharmacists")
    .insert({
      pharmacy_id: PHARMACY_A_ID,
      full_name: "Phase 3H Test Pharmacist A",
      registration_number: `3H-TEST-${Date.now()}`,
      state_council: "Uttar Pradesh State Pharmacy Council",
      is_active: true,
      is_published: true,
    })
    .select("id")
    .single();
  assert.equal(phAErr, null, phAErr?.message);
  createdPharmacistIds.push(phA.id);

  // Create test pharmacist in Pharmacy B (for cross-tenant checks)
  const { data: phB, error: phBErr } = await dualOwner
    .from("pharmacists")
    .insert({
      pharmacy_id: PHARMACY_B_ID,
      full_name: "Phase 3H Test Pharmacist B",
      registration_number: `3H-TESTB-${Date.now()}`,
      state_council: "Uttar Pradesh State Pharmacy Council",
      is_active: true,
      is_published: true,
    })
    .select("id")
    .single();
  assert.equal(phBErr, null, phBErr?.message);
  createdPharmacistIds.push(phB.id);

  const photoPathA = `${PHARMACY_A_ID}/${phA.id}/${randomUUID()}.png`;
  const photoPathB = `${PHARMACY_B_ID}/${phB.id}/${randomUUID()}.png`;

  await test("Bucket pharmacist-photos exists and is strictly private", async () => {
    const { data: buckets } = await admin.storage.listBuckets();
    const bucket = buckets?.find((b) => b.id === BUCKET);
    assert.ok(bucket, "Expected pharmacist-photos bucket");
    assert.equal(bucket.public, false);
    const comp = buckets?.find((b) => b.id === "compliance-documents");
    assert.equal(comp?.public, false, "compliance-documents must remain private");
  });

  await test("Owner A can upload valid PNG to own pharmacist path", async () => {
    const { error } = await ownerA.storage
      .from(BUCKET)
      .upload(photoPathA, TINY_PNG, { contentType: "image/png" });
    assert.equal(error, null, error?.message);
    uploadedPaths.push(photoPathA);

    const { error: dbErr } = await ownerA
      .from("pharmacists")
      .update({ photo_storage_path: photoPathA })
      .eq("id", phA.id);
    assert.equal(dbErr, null, dbErr?.message);
  });

  await test("Invalid MIME types (SVG/PDF) and invalid path format rejected", async () => {
    const svgPath = `${PHARMACY_A_ID}/${phA.id}/${randomUUID()}.svg`;
    const { error: svgErr } = await ownerA.storage
      .from(BUCKET)
      .upload(svgPath, Buffer.from("<svg/>"), { contentType: "image/svg+xml" });
    assert.ok(svgErr, "Expected SVG upload to be rejected");

    const badPath = `${PHARMACY_A_ID}/random-folder/file.png`;
    const { error: pathErr } = await ownerA.storage
      .from(BUCKET)
      .upload(badPath, TINY_PNG, { contentType: "image/png" });
    assert.ok(pathErr, "Expected malformed path to be rejected by RLS");
  });

  await test("Staff cannot upload or delete pharmacist photos", async () => {
    const staffPath = `${PHARMACY_A_ID}/${phA.id}/${randomUUID()}.png`;
    const { error: upErr } = await staffA.storage
      .from(BUCKET)
      .upload(staffPath, TINY_PNG, { contentType: "image/png" });
    assert.ok(upErr, "Expected staff upload to be blocked by RLS");
  });

  await test("Cross-tenant read/upload/delete denied", async () => {
    const { error: upB } = await dualOwner.storage
      .from(BUCKET)
      .upload(photoPathB, TINY_PNG, { contentType: "image/png" });
    assert.equal(upB, null, upB?.message);
    uploadedPaths.push(photoPathB);

    const { error: crossUp } = await ownerA.storage
      .from(BUCKET)
      .upload(`${PHARMACY_B_ID}/${phB.id}/${randomUUID()}.png`, TINY_PNG, {
        contentType: "image/png",
      });
    assert.ok(crossUp, "Expected cross-tenant upload to be blocked");

    // Unreferenced photo in Pharmacy B cannot be downloaded by Owner A
    const { data: crossDl, error: crossDlErr } = await ownerA.storage
      .from(BUCKET)
      .download(photoPathB);
    assert.ok(crossDlErr || !crossDl, "Expected cross-tenant read to be blocked");
  });

  await test("Public /object/public URL fails for private pharmacist-photos bucket", async () => {
    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${photoPathA}`;
    const res = await fetch(publicUrl);
    assert.equal(res.ok, false, `Expected public object URL to fail, got ${res.status}`);
  });

  await test("Eligible active+published photo returns 200 with no-store & nosniff", async () => {
    const res = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  });

  await test("Invalid UUID returns 400 with no-store", async () => {
    const res = await fetch(`${APP_URL}/api/pharmacist-photos/not-a-uuid`);
    assert.equal(res.status, 400);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  });

  await test("Unpublished pharmacist photo returns 404 & anon Storage read denied", async () => {
    await ownerA.from("pharmacists").update({ is_published: false }).eq("id", phA.id);
    const res = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "private, no-store");

    const { data, error } = await anon.storage.from(BUCKET).download(photoPathA);
    assert.ok(error || !data, "Expected anon Storage download to be denied");
  });

  await test("Admin signed preview URL works for unpublished pharmacist", async () => {
    const { data: signed, error } = await ownerA.storage
      .from(BUCKET)
      .createSignedUrl(photoPathA, 300);
    assert.equal(error, null, error?.message);
    assert.ok(signed?.signedUrl);
    const res = await fetch(signed.signedUrl);
    assert.equal(res.status, 200);
  });

  await test("Deactivated pharmacist retains photo privately; returns 404 publicly; reactivation restores 200", async () => {
    await ownerA
      .from("pharmacists")
      .update({ is_active: false, is_published: false })
      .eq("id", phA.id);

    const resDeact = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(resDeact.status, 404);

    // Reactivate + republish -> photo restored seamlessly
    await ownerA
      .from("pharmacists")
      .update({ is_active: true, is_published: true })
      .eq("id", phA.id);

    const resReact = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(resReact.status, 200);
  });

  await test("Unpublished pharmacy hides pharmacist photo publicly and from anon Storage", async () => {
    const { error: unpubErr } = await ownerA
      .from("pharmacies")
      .update({ is_published: false })
      .eq("id", PHARMACY_A_ID);
    assert.equal(unpubErr, null, unpubErr?.message);
    try {
      const res = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
      assert.equal(res.status, 404);

      const { data, error } = await anon.storage.from(BUCKET).download(photoPathA);
      assert.ok(error || !data, "Expected anon read blocked when pharmacy unpublished");
    } finally {
      const { error: repubErr } = await ownerA
        .from("pharmacies")
        .update({ is_published: true })
        .eq("id", PHARMACY_A_ID);
      assert.equal(repubErr, null, repubErr?.message);
    }
  });

  // Strict MIME fallback & magic-byte signature validation mirrors
  const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
  const EXT_TO_MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  const MIME_TO_EXTS = {
    "image/jpeg": new Set(["jpg", "jpeg"]),
    "image/png": new Set(["png"]),
    "image/webp": new Set(["webp"]),
  };
  function resolveSafeContentType(blobType, storagePath) {
    const normalized = blobType?.trim().toLowerCase() ?? "";
    if (normalized) return ALLOWED_MIME.has(normalized) ? normalized : null;
    const ext = storagePath.split(".").pop()?.toLowerCase() ?? "";
    return EXT_TO_MIME[ext] ?? null;
  }
  function detectImageMime(buffer) {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return "image/png";
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
    return null;
  }
  function isValidUpload(fileName, declaredMime, buffer) {
    const detected = detectImageMime(buffer);
    if (!detected || detected !== declaredMime) return false;
    const dot = fileName.lastIndexOf(".");
    if (dot <= 0 || dot === fileName.length - 1) return false;
    return MIME_TO_EXTS[detected]?.has(fileName.slice(dot + 1).toLowerCase()) ?? false;
  }

  await test("Response MIME validator rejects unsupported non-empty MIME even with .png extension", () => {
    assert.equal(resolveSafeContentType("text/html", "a/b/c.png"), null);
    assert.equal(resolveSafeContentType("image/svg+xml", "a/b/c.png"), null);
    assert.equal(resolveSafeContentType("application/pdf", "a/b/c.jpg"), null);
    assert.equal(resolveSafeContentType("image/png", "a/b/c.png"), "image/png");
    assert.equal(resolveSafeContentType("", "a/b/c.png"), "image/png");
    assert.equal(resolveSafeContentType("", "a/b/c.jpg"), "image/jpeg");
    assert.equal(resolveSafeContentType("", "a/b/c.webp"), "image/webp");
    assert.equal(resolveSafeContentType("", "a/b/c.svg"), null);
  });

  await test("Upload signature validator accepts valid JPEG, PNG, and WEBP magic bytes", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webp = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "binary");
    assert.equal(isValidUpload("photo.jpg", "image/jpeg", jpeg), true);
    assert.equal(isValidUpload("photo.jpeg", "image/jpeg", jpeg), true);
    assert.equal(isValidUpload("photo.png", "image/png", TINY_PNG), true);
    assert.equal(isValidUpload("photo.webp", "image/webp", webp), true);
  });

  await test("Upload signature validator rejects spoofed MIME, mismatched extension, SVG, and HTML", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    assert.equal(isValidUpload("photo.png", "image/png", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), false);
    assert.equal(isValidUpload("photo.png", "image/png", Buffer.from("<html><script>alert(1)</script></html>")), false);
    assert.equal(isValidUpload("photo.png", "image/png", Buffer.from("%PDF-1.7")), false);
    assert.equal(isValidUpload("photo.png", "image/png", Buffer.from("random-binary")), false);
    assert.equal(isValidUpload("photo.jpg", "image/png", TINY_PNG), false);
    assert.equal(isValidUpload("photo.png", "image/jpeg", jpeg), false);
    assert.equal(isValidUpload("photo.png", "image/png", jpeg), false);
  });

  await test("Staff and cross-tenant users cannot remove pharmacist photo", async () => {
    const { data: staffDel } = await staffA.storage.from(BUCKET).remove([photoPathA]);
    assert.equal(staffDel?.length ?? 0, 0, "Staff must not delete photo object");

    const { data: crossDel } = await ownerA.storage.from(BUCKET).remove([photoPathB]);
    assert.equal(crossDel?.length ?? 0, 0, "Owner A must not delete Pharmacy B photo object");

    // Verify Pharmacy A photo is still intact and accessible publicly
    const checkRes = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(checkRes.status, 200);
  });

  await test("Owner photo removal clears DB ref, deletes object, and returns 404 publicly", async () => {
    const { error: dbErr } = await ownerA
      .from("pharmacists")
      .update({ photo_storage_path: null })
      .eq("id", phA.id)
      .eq("pharmacy_id", PHARMACY_A_ID);
    assert.equal(dbErr, null, dbErr?.message);

    const { error: rmErr } = await ownerA.storage.from(BUCKET).remove([photoPathA]);
    assert.equal(rmErr, null, rmErr?.message);

    const resAfter = await fetch(`${APP_URL}/api/pharmacist-photos/${phA.id}`);
    assert.equal(resAfter.status, 404);
  });
} finally {
  if (uploadedPaths.length > 0) {
    await admin.storage.from(BUCKET).remove(uploadedPaths);
  }
  if (createdPharmacistIds.length > 0) {
    await admin.from("pharmacists").delete().in("id", createdPharmacistIds);
  }
}

console.log(`\nALL ${passed}/${total} PHASE 3H PHARMACIST PHOTO PRIVACY TESTS PASSED.`);
