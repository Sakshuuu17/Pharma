"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AdminAuthorizationError,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface StockPublicationActionState {
  status: "idle" | "error" | "success";
  message?: string;
  savedAt?: string;
}

const createSnapshotSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Publication title must be at least 3 characters.")
    .max(140),
  summary: z.string().trim().max(600).optional().or(z.literal("")),
  publishNow: z.boolean().default(false),
});

/**
 * Generates an immutable weekly stock snapshot server-side via PostgreSQL RPC
 * (`create_and_publish_stock_snapshot`). Never accepts client-supplied stock
 * quantities, medicine arrays, or pharmacy IDs.
 */
export async function createStockPublicationAction(
  _prevState: StockPublicationActionState,
  formData: FormData
): Promise<StockPublicationActionState> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext({ allowedRoles: ["owner", "manager"] });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof AdminAuthorizationError
          ? error.message
          : "Authorization failed.",
    };
  }

  const parsed = createSnapshotSchema.safeParse({
    title: formData.get("title")?.toString() ?? "",
    summary: formData.get("summary")?.toString() ?? "",
    publishNow: formData.get("intent")?.toString() === "publish",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid publication input.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { data: created, error } = await supabase.rpc(
    "create_and_publish_stock_snapshot",
    {
      target_pharmacy_id: pharmacyId,
      p_title: parsed.data.title,
      p_summary: parsed.data.summary || null,
      p_publish: parsed.data.publishNow,
    }
  );

  if (error || !created) {
    return {
      status: "error",
      message: error?.message ?? "Unable to create stock publication.",
    };
  }

  revalidatePath("/admin/stock-updates");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: parsed.data.publishNow
      ? "Weekly stock snapshot published to your public storefront."
      : "Draft stock snapshot created. Review it before publishing.",
    savedAt: (created as { updated_at: string }).updated_at,
  };
}

export async function setStockPublicationStatusAction(
  publicationId: string,
  targetStatus: "published" | "archived"
): Promise<{ ok: boolean; error?: string }> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext({ allowedRoles: ["owner", "manager"] });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof AdminAuthorizationError
          ? error.message
          : "Authorization failed.",
    };
  }

  const idParsed = z.string().uuid().safeParse(publicationId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid publication identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { error } = await supabase.rpc("set_stock_publication_status", {
    target_publication_id: idParsed.data,
    target_status: targetStatus,
  });

  if (error) {
    return {
      ok: false,
      error: error.message ?? "Unable to update publication status.",
    };
  }

  revalidatePath("/admin/stock-updates");
  revalidatePath(`/${pharmacySlug}`);

  return { ok: true };
}
