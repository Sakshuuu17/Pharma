import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PHARMACIST_PHOTOS_BUCKET = "pharmacist-photos";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const uuidSchema = z.string().uuid();

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function notFoundResponse() {
  return new NextResponse(null, {
    status: 404,
    headers: NO_STORE_HEADERS,
  });
}

function resolveSafeContentType(
  blobType: string | undefined,
  storagePath: string
): string | null {
  const normalized = blobType?.trim().toLowerCase() ?? "";
  if (normalized) {
    return ALLOWED_MIME_TYPES.has(normalized) ? normalized : null;
  }
  const ext = storagePath.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? null;
}

/**
 * Controlled public delivery endpoint for eligible pharmacist photographs.
 *
 * Security invariants:
 * - Always uses an anonymous (non-cookie, non-service-role) Supabase client so
 *   both `public.public_pharmacists` AND private Storage RLS are enforced.
 * - Returns `Cache-Control: private, no-store` so deactivated or unpublished
 *   pharmacist photos stop being served immediately.
 * - Never exposes Storage paths, signed URLs, or database errors.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ pharmacistId: string }> }
) {
  const { pharmacistId } = await context.params;
  const parsedId = uuidSchema.safeParse(pharmacistId);
  if (!parsedId.success) {
    return new NextResponse(null, {
      status: 400,
      headers: NO_STORE_HEADERS,
    });
  }

  const env = getPublicEnv();
  if (!env) {
    return notFoundResponse();
  }

  // Strictly anonymous client: never forwards admin session cookies and never
  // uses a service-role key.
  const supabase = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );

  const { data: pharmacist, error: queryError } = await supabase
    .from("public_pharmacists")
    .select("photo_storage_path")
    .eq("id", parsedId.data)
    .maybeSingle();

  const photoPath = (pharmacist?.photo_storage_path as string | null) ?? null;
  if (queryError || !photoPath) {
    return notFoundResponse();
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(PHARMACIST_PHOTOS_BUCKET)
    .download(photoPath);

  if (downloadError || !blob) {
    return notFoundResponse();
  }

  const contentType = resolveSafeContentType(blob.type, photoPath);
  if (!contentType) {
    return notFoundResponse();
  }

  const bytes = await blob.arrayBuffer();
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
