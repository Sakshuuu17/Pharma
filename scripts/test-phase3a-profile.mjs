/**
 * PharmaSite by VinayakAI — Phase 3A Live Pharmacy Profile Test Suite
 *
 * Tests all 10 required scenarios directly against LOCAL Supabase
 * (`http://127.0.0.1:54321`) and restores seed state in `finally`.
 */

import assert from "node:assert/strict";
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

const FIXTURE_PASSWORD = "LocalDev#2026";
const PHARMACY_A_ID = "a0000000-0000-0000-0000-000000000001";
const PHARMACY_B_ID = "b0000000-0000-0000-0000-000000000002";
const PHARMACY_A_SLUG = "arogya-medical-lucknow";

// Exact copy of validation rules from src/lib/validation/schemas.ts
const pharmacyProfileSchema = z.object({
  name: z.string().trim().min(2).max(140),
  legal_name: z.string().trim().max(160).optional().or(z.literal("")),
  tagline: z.string().trim().max(160).optional().or(z.literal("")),
  description: z.string().trim().max(1200).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9][0-9\s\-()]{6,18}[0-9]$/)
    .optional()
    .or(z.literal("")),
  email: z.string().trim().email().max(160).optional().or(z.literal("")),
  address_line1: z.string().trim().max(200).optional().or(z.literal("")),
  address_line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  district: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().min(2).max(100).default("Uttar Pradesh"),
  postal_code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/)
    .optional()
    .or(z.literal("")),
});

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
const { data: originalA } = await admin
  .from("pharmacies")
  .select("*")
  .eq("id", PHARMACY_A_ID)
  .single();

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

try {
  // 1. Owner can view & update Pharmacy A profile
  await test("Owner can view and update Pharmacy A profile", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });

    const { data, error } = await client
      .from("pharmacies")
      .update({
        tagline: "Updated Gomti Nagar neighborhood pharmacy",
        address_line2: "Near Patrakar Puram",
      })
      .eq("id", PHARMACY_A_ID)
      .select("id, tagline, address_line2")
      .single();

    assert.equal(error, null);
    assert.equal(data.tagline, "Updated Gomti Nagar neighborhood pharmacy");
    assert.equal(data.address_line2, "Near Patrakar Puram");
  });

  // 2. Manager role is allowed to update assigned pharmacy profile (verified via policy & temporary manager check)
  await test("Manager role can update assigned pharmacy profile", async () => {
    const staffUserId = "10000000-0000-0000-0000-000000000003";
    await admin
      .from("pharmacy_admins")
      .update({ role: "manager" })
      .eq("user_id", staffUserId)
      .eq("pharmacy_id", PHARMACY_A_ID);

    try {
      const client = makeClient();
      await client.auth.signInWithPassword({
        email: "staff-a@pharmasite.local",
        password: FIXTURE_PASSWORD,
      });
      const { data, error } = await client
        .from("pharmacies")
        .update({ description: "Manager-updated pharmacy overview" })
        .eq("id", PHARMACY_A_ID)
        .select("description")
        .single();
      assert.equal(error, null);
      assert.equal(data.description, "Manager-updated pharmacy overview");
    } finally {
      await admin
        .from("pharmacy_admins")
        .update({ role: "staff" })
        .eq("user_id", staffUserId)
        .eq("pharmacy_id", PHARMACY_A_ID);
    }
  });

  // 3. Staff cannot update pharmacy profile
  await test("Staff cannot update pharmacy profile", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "staff-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });

    const { data } = await client
      .from("pharmacies")
      .update({ name: "Unauthorized Staff Rename" })
      .eq("id", PHARMACY_A_ID)
      .select("id");

    assert.equal(data?.length ?? 0, 0, "Staff update must affect 0 rows");
  });

  // 4. Pharmacy A owner cannot update Pharmacy B
  await test("Owner of Pharmacy A cannot update Pharmacy B", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });

    const { data } = await client
      .from("pharmacies")
      .update({ name: "Hijacked Pharmacy B" })
      .eq("id", PHARMACY_B_ID)
      .select("id");

    assert.equal(data?.length ?? 0, 0, "Cross-tenant update must affect 0 rows");
  });

  // 5. Dual-pharmacy owner updates only the explicitly targeted pharmacy
  await test("Dual-pharmacy owner updates only selected pharmacy", async () => {
    const { data: beforeB } = await admin
      .from("pharmacies")
      .select("tagline")
      .eq("id", PHARMACY_B_ID)
      .single();

    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "dual-owner@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });

    const { error } = await client
      .from("pharmacies")
      .update({ tagline: "Dual-owner edit strictly on Pharmacy A" })
      .eq("id", PHARMACY_A_ID);
    assert.equal(error, null);

    const { data: afterB } = await admin
      .from("pharmacies")
      .select("tagline")
      .eq("id", PHARMACY_B_ID)
      .single();
    assert.equal(afterB.tagline, beforeB.tagline);
  });

  // 6. Protected verification, active, and slug fields cannot be modified
  await test("Protected fields (verification_status, is_active, slug) blocked", async () => {
    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });

    const resVerify = await client
      .from("pharmacies")
      .update({ licence_verification_status: "verified" })
      .eq("id", PHARMACY_A_ID);
    assert.ok(resVerify.error, "Expected verification_status update to fail");

    const resActive = await client
      .from("pharmacies")
      .update({ is_active: false })
      .eq("id", PHARMACY_A_ID);
    assert.ok(resActive.error, "Expected is_active update to fail");

    const resSlug = await client
      .from("pharmacies")
      .update({ slug: "changed-slug-attempt" })
      .eq("id", PHARMACY_A_ID);
    assert.ok(resSlug.error, "Expected slug update to fail");
  });

  // 7. Invalid email, phone, and PIN inputs are rejected by Zod schema
  await test("Invalid email, phone, and PIN inputs rejected", async () => {
    assert.equal(
      pharmacyProfileSchema.safeParse({
        name: "Test Pharmacy",
        email: "not-an-email",
      }).success,
      false
    );
    assert.equal(
      pharmacyProfileSchema.safeParse({
        name: "Test Pharmacy",
        phone: "abc-not-a-phone",
      }).success,
      false
    );
    assert.equal(
      pharmacyProfileSchema.safeParse({
        name: "Test Pharmacy",
        postal_code: "12345",
      }).success,
      false
    );
  });

  // 8. Empty optional fields handled cleanly
  await test("Empty optional fields validate and save as null", async () => {
    const parsed = pharmacyProfileSchema.safeParse({
      name: "Arogya Medical Store",
      legal_name: "",
      tagline: "",
      description: "",
      phone: "",
      email: "",
      address_line1: "",
      address_line2: "",
      city: "",
      district: "",
      state: "Uttar Pradesh",
      postal_code: "",
    });
    assert.equal(parsed.success, true);

    const client = makeClient();
    await client.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data, error } = await client
      .from("pharmacies")
      .update({ address_line2: null, description: null })
      .eq("id", PHARMACY_A_ID)
      .select("address_line2, description")
      .single();
    assert.equal(error, null);
    assert.equal(data.address_line2, null);
    assert.equal(data.description, null);
  });

  // 9. Saved changes persist on fresh re-fetch
  await test("Saved profile changes persist after fresh query", async () => {
    const writer = makeClient();
    await writer.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    await writer
      .from("pharmacies")
      .update({ tagline: "Persisted storefront tagline" })
      .eq("id", PHARMACY_A_ID);

    const reader = makeClient();
    await reader.auth.signInWithPassword({
      email: "owner-a@pharmasite.local",
      password: FIXTURE_PASSWORD,
    });
    const { data } = await reader
      .from("pharmacies")
      .select("tagline")
      .eq("id", PHARMACY_A_ID)
      .single();
    assert.equal(data.tagline, "Persisted storefront tagline");
  });

  // 10. Public storefront view displays approved saved info & hides unpublished licence
  await test("Public storefront view reflects saved profile & masks unpublished licence", async () => {
    const anon = makeClient();
    const { data, error } = await anon
      .from("public_pharmacy_profiles")
      .select("name, tagline, city, state, drug_licence_number")
      .eq("slug", PHARMACY_A_SLUG)
      .single();

    assert.equal(error, null);
    assert.equal(data.name, originalA.name);
    assert.equal(data.tagline, "Persisted storefront tagline");
    assert.equal(
      data.drug_licence_number,
      null,
      "Unpublished licence must stay masked on public storefront view"
    );
  });
} finally {
  // Restore Pharmacy A to exact pre-test seed state
  await admin
    .from("pharmacies")
    .update({
      name: originalA.name,
      legal_name: originalA.legal_name,
      tagline: originalA.tagline,
      description: originalA.description,
      phone: originalA.phone,
      email: originalA.email,
      address_line1: originalA.address_line1,
      address_line2: originalA.address_line2,
      city: originalA.city,
      district: originalA.district,
      state: originalA.state,
      postal_code: originalA.postal_code,
    })
    .eq("id", PHARMACY_A_ID);
}

console.log(`\nALL ${passed}/10 PHASE 3A PHARMACY PROFILE TESTS PASSED.`);
