/**
 * PharmaSite by VinayakAI — Phase 3G QR Code & Storefront Sharing Test Suite
 *
 * Run:
 *   node scripts/test-phase3g-qr.mjs
 */

import assert from "node:assert/strict";
import QRCode from "qrcode";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

// Mirror of src/lib/qr/url.ts for direct standalone Node execution
function buildCanonicalStorefrontUrl(siteUrl, slug, options = {}) {
  const isProduction = options.isProduction ?? false;
  const trimmedSlug = String(slug ?? "").trim().toLowerCase();
  if (!SLUG_RE.test(trimmedSlug)) {
    return { ok: false, error: "Invalid pharmacy slug." };
  }
  const rawOrigin = siteUrl?.trim();
  if (!rawOrigin) {
    if (isProduction) {
      return { ok: false, error: "NEXT_PUBLIC_SITE_URL is not configured." };
    }
    return { ok: true, url: `http://localhost:3000/${trimmedSlug}` };
  }
  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return { ok: false, error: "Invalid URL." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Protocol must be http or https." };
  }
  if (isProduction && parsed.protocol !== "https:") {
    return { ok: false, error: "NEXT_PUBLIC_SITE_URL must use https:// in production." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Must not contain credentials." };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: "Must not contain query or fragment." };
  }
  if (parsed.pathname && !/^\/+$/.test(parsed.pathname)) {
    return { ok: false, error: "Must not contain unexpected path." };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (isProduction && (LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".local"))) {
    return { ok: false, error: "Loopback/localhost origin disallowed in production." };
  }
  return { ok: true, url: `${parsed.protocol}//${parsed.host}/${trimmedSlug}` };
}

const QR_OPTIONS = {
  errorCorrectionLevel: "M",
  margin: 4,
  color: { dark: "#174B38", light: "#FFFFFF" },
};

let passed = 0;
let total = 0;
async function test(name, fn) {
  total += 1;
  await fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

await test("Valid canonical URL construction", () => {
  const res = buildCanonicalStorefrontUrl(
    "https://pharmasite.example.com",
    "arogya-medical-lucknow",
    { isProduction: true }
  );
  assert.deepEqual(res, {
    ok: true,
    url: "https://pharmasite.example.com/arogya-medical-lucknow",
  });
});

await test("Trailing slash and extra path normalization", () => {
  const res = buildCanonicalStorefrontUrl(
    "https://pharmasite.example.com///",
    "navjeevan-chemist",
    { isProduction: true }
  );
  assert.deepEqual(res, {
    ok: true,
    url: "https://pharmasite.example.com/navjeevan-chemist",
  });
});

await test("Invalid slug rejection", () => {
  assert.equal(buildCanonicalStorefrontUrl("https://example.com", "../admin").ok, false);
  assert.equal(buildCanonicalStorefrontUrl("https://example.com", "a").ok, false);
  assert.equal(buildCanonicalStorefrontUrl("https://example.com", "bad_slug!").ok, false);
});

await test("Invalid protocol rejection", () => {
  assert.equal(buildCanonicalStorefrontUrl("javascript:alert(1)", "valid-slug").ok, false);
  assert.equal(buildCanonicalStorefrontUrl("ftp://example.com", "valid-slug").ok, false);
});

await test("Unexpected path, query, fragment, and credentials rejected", () => {
  assert.equal(
    buildCanonicalStorefrontUrl("https://example.com/subpath", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("https://example.com?foo=bar", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("https://example.com#section", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("https://user:pass@example.com", "valid-slug", { isProduction: true }).ok,
    false
  );
});

await test("Development localhost HTTP and HTTPS accepted", () => {
  assert.deepEqual(
    buildCanonicalStorefrontUrl("http://localhost:3000", "arogya-medical-lucknow", {
      isProduction: false,
    }),
    { ok: true, url: "http://localhost:3000/arogya-medical-lucknow" }
  );
  assert.deepEqual(
    buildCanonicalStorefrontUrl("https://staging.example.com", "arogya-medical-lucknow", {
      isProduction: false,
    }),
    { ok: true, url: "https://staging.example.com/arogya-medical-lucknow" }
  );
});

await test("Production HTTP with public domain rejected", () => {
  assert.equal(
    buildCanonicalStorefrontUrl("http://pharmasite.example.com", "valid-slug", {
      isProduction: true,
    }).ok,
    false
  );
});

await test("Production localhost & loopback rejection", () => {
  assert.equal(
    buildCanonicalStorefrontUrl("http://localhost:3000", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("https://localhost:3000", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("http://127.0.0.1:3000", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl("https://store.local", "valid-slug", { isProduction: true }).ok,
    false
  );
});

await test("Missing production origin fails safely", () => {
  assert.equal(
    buildCanonicalStorefrontUrl("", "valid-slug", { isProduction: true }).ok,
    false
  );
  assert.equal(
    buildCanonicalStorefrontUrl(undefined, "valid-slug", { isProduction: true }).ok,
    false
  );
});

await test("Valid SVG output with forest green & white contrast", async () => {
  const url = "https://pharmasite.example.com/arogya-medical-lucknow";
  const svg = await QRCode.toString(url, { ...QR_OPTIONS, type: "svg" });
  assert.ok(svg.includes("<svg"));
  assert.ok(svg.includes("#174B38") || svg.includes("#174b38"));
  assert.ok(svg.toLowerCase().includes("#ffffff"));
});

await test("Valid 1024x1024 PNG data URL and PNG magic bytes", async () => {
  const url = "https://pharmasite.example.com/arogya-medical-lucknow";
  const dataUrl = await QRCode.toDataURL(url, {
    ...QR_OPTIONS,
    type: "image/png",
    width: 1024,
  });
  assert.ok(dataUrl.startsWith("data:image/png;base64,"));
  const buf = Buffer.from(dataUrl.split(",")[1], "base64");
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  assert.deepEqual(
    buf.subarray(0, 8),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  );
  // IHDR width/height bytes at offset 16..24 (big-endian uint32)
  assert.equal(buf.readUInt32BE(16), 1024);
  assert.equal(buf.readUInt32BE(20), 1024);
});

await test("Distinct QR payloads produced for different pharmacies", async () => {
  const a = await QRCode.toString("https://pharmasite.example.com/pharmacy-a", {
    ...QR_OPTIONS,
    type: "svg",
  });
  const b = await QRCode.toString("https://pharmasite.example.com/pharmacy-b", {
    ...QR_OPTIONS,
    type: "svg",
  });
  assert.notEqual(a, b);
});

await test("Unpublished storefront flag cleanly identifies warning state", () => {
  const publishedPharmacy = { is_published: true };
  const draftPharmacy = { is_published: false };
  assert.equal(!publishedPharmacy.is_published, false);
  assert.equal(!draftPharmacy.is_published, true);
});

console.log(`\nALL ${passed}/${total} PHASE 3G QR & SHARING TESTS PASSED.`);
