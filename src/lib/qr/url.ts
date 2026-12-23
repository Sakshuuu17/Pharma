import { pharmacySlugSchema } from "@/lib/validation/schemas";

export type CanonicalUrlResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]);

/**
 * Builds the canonical public storefront URL for a verified pharmacy slug.
 *
 * Security rules:
 * - Validates slug with `pharmacySlugSchema`.
 * - Accepts only valid HTTP/HTTPS origins (rejects javascript:, data:, etc.).
 * - In production, rejects missing, loopback, or localhost origins so printed
 *   QR codes never encode broken local URLs.
 */
export function buildCanonicalStorefrontUrl(
  siteUrl: string | null | undefined,
  slug: string,
  options: { isProduction?: boolean } = {}
): CanonicalUrlResult {
  const isProduction =
    options.isProduction ?? process.env.NODE_ENV === "production";

  const parsedSlug = pharmacySlugSchema.safeParse(slug);
  if (!parsedSlug.success) {
    return { ok: false, error: "Invalid pharmacy slug." };
  }

  const rawOrigin = siteUrl?.trim();
  if (!rawOrigin) {
    if (isProduction) {
      return {
        ok: false,
        error:
          "NEXT_PUBLIC_SITE_URL is not configured. Set your production HTTPS domain before generating QR codes.",
      };
    }
    return {
      ok: true,
      url: `http://localhost:3000/${parsedSlug.data}`,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawOrigin);
  } catch {
    return {
      ok: false,
      error: "NEXT_PUBLIC_SITE_URL is not a valid URL.",
    };
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      error: "Site URL must use http:// or https:// protocol.",
    };
  }

  if (isProduction && parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      error: "NEXT_PUBLIC_SITE_URL must use https:// in production.",
    };
  }

  if (parsedUrl.username || parsedUrl.password) {
    return {
      ok: false,
      error: "NEXT_PUBLIC_SITE_URL must not contain embedded credentials.",
    };
  }

  if (parsedUrl.search || parsedUrl.hash) {
    return {
      ok: false,
      error:
        "NEXT_PUBLIC_SITE_URL must not contain query parameters or fragments.",
    };
  }

  if (parsedUrl.pathname && !/^\/+$/.test(parsedUrl.pathname)) {
    return {
      ok: false,
      error:
        "NEXT_PUBLIC_SITE_URL must be an origin only (no unexpected path segment).",
    };
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (isProduction && (LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".local"))) {
    return {
      ok: false,
      error:
        "NEXT_PUBLIC_SITE_URL cannot point to localhost or a loopback address in production.",
    };
  }

  // Only trailing slashes were permitted; compose canonical origin cleanly.
  const cleanOrigin = `${parsedUrl.protocol}//${parsedUrl.host}`;
  return {
    ok: true,
    url: `${cleanOrigin}/${parsedSlug.data}`,
  };
}
