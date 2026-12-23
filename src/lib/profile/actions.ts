"use server";

import { revalidatePath } from "next/cache";
import {
  AdminAuthorizationError,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pharmacyProfileSchema } from "@/lib/validation/schemas";

export interface ProfileActionState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  savedAt?: string;
}

function toNullable(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Updates permitted pharmacy profile fields for the currently authorized
 * active pharmacy. Strictly enforces owner/manager roles server-side and
 * uses an explicit column allow-list (never trusts client-supplied IDs or
 * protected verification/lifecycle fields).
 */
export async function updatePharmacyProfileAction(
  _prevState: ProfileActionState,
  formData: FormData
): Promise<ProfileActionState> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext({
      allowedRoles: ["owner", "manager"],
    });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return {
        status: "error",
        message: error.message,
      };
    }
    return {
      status: "error",
      message: "Unable to verify authorization.",
    };
  }

  const raw = {
    name: formData.get("name")?.toString() ?? "",
    legal_name: formData.get("legal_name")?.toString() ?? "",
    tagline: formData.get("tagline")?.toString() ?? "",
    description: formData.get("description")?.toString() ?? "",
    phone: formData.get("phone")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    address_line1: formData.get("address_line1")?.toString() ?? "",
    address_line2: formData.get("address_line2")?.toString() ?? "",
    city: formData.get("city")?.toString() ?? "",
    district: formData.get("district")?.toString() ?? "",
    state: formData.get("state")?.toString() ?? "Uttar Pradesh",
    postal_code: formData.get("postal_code")?.toString() ?? "",
  };

  const parsed = pharmacyProfileSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      status: "error",
      message: "Please fix the highlighted fields and try again.",
      fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "Database connection is not configured.",
    };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  // Strict allow-list — protected fields (is_active, is_published, slug,
  // licence_verification_status, verified_at, verified_by) are never touched.
  const payload = {
    name: parsed.data.name,
    legal_name: toNullable(parsed.data.legal_name),
    tagline: toNullable(parsed.data.tagline),
    description: toNullable(parsed.data.description),
    phone: toNullable(parsed.data.phone),
    email: toNullable(parsed.data.email),
    address_line1: toNullable(parsed.data.address_line1),
    address_line2: toNullable(parsed.data.address_line2),
    city: toNullable(parsed.data.city),
    district: toNullable(parsed.data.district),
    state: parsed.data.state,
    postal_code: toNullable(parsed.data.postal_code),
  };

  const { data: updated, error: updateError } = await supabase
    .from("pharmacies")
    .update(payload)
    .eq("id", pharmacyId)
    .select("id, updated_at")
    .single();

  if (updateError || !updated) {
    return {
      status: "error",
      message: "Unable to save pharmacy profile changes. Please try again.",
    };
  }

  // Record append-only audit event (non-blocking failure safe)
  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PROFILE_UPDATED",
    entity_type: "pharmacy",
    entity_id: pharmacyId,
    metadata: {
      updated_fields: Object.keys(payload),
    },
  });

  revalidatePath("/admin/profile");
  revalidatePath("/admin/dashboard");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: "Pharmacy profile saved successfully.",
    savedAt: updated.updated_at as string,
  };
}
