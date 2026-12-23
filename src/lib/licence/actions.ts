"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  AdminAuthorizationError,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pharmacyLicenceSchema } from "@/lib/validation/schemas";

const COMPLIANCE_BUCKET = "compliance-documents";
const MAX_LICENCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const SIGNED_URL_TTL_SECONDS = 120; // 2 minutes

const MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export interface LicenceActionState {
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
 * Updates permitted drug licence metadata for the authorized active pharmacy.
 * Strictly forbids setting verification_status, verified_at, or verified_by.
 */
export async function updateLicenceDetailsAction(
  _prevState: LicenceActionState,
  formData: FormData
): Promise<LicenceActionState> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext({
      allowedRoles: ["owner", "manager"],
    });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "Unable to verify authorization." };
  }

  const raw = {
    drug_licence_number: formData.get("drug_licence_number")?.toString() ?? "",
    licence_type: formData.get("licence_type")?.toString() ?? "",
    licence_issued_at: formData.get("licence_issued_at")?.toString() ?? "",
    licence_expires_at: formData.get("licence_expires_at")?.toString() ?? "",
    licence_issuing_authority:
      formData.get("licence_issuing_authority")?.toString() ?? "",
    licence_is_published: formData.get("licence_is_published") === "on",
  };

  const parsed = pharmacyLicenceSchema.safeParse(raw);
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

  const issuedAt = toNullable(parsed.data.licence_issued_at);
  const expiresAt = toNullable(parsed.data.licence_expires_at);
  if (issuedAt && expiresAt && expiresAt < issuedAt) {
    return {
      status: "error",
      message: "Expiry date cannot be earlier than the issue date.",
      fieldErrors: {
        licence_expires_at: "Expiry date must be on or after the issue date.",
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  // Strict allow-list: verification fields are never written by client actions.
  const payload = {
    drug_licence_number: parsed.data.drug_licence_number,
    licence_type: toNullable(parsed.data.licence_type),
    licence_issued_at: issuedAt,
    licence_expires_at: expiresAt,
    licence_issuing_authority: toNullable(parsed.data.licence_issuing_authority),
    licence_is_published: parsed.data.licence_is_published,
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
      message: "Unable to save licence details. Please try again.",
    };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "LICENCE_UPDATED",
    entity_type: "pharmacy",
    entity_id: pharmacyId,
    metadata: {
      updated_fields: Object.keys(payload),
      licence_is_published: payload.licence_is_published,
    },
  });

  revalidatePath("/admin/licence");
  revalidatePath("/admin/dashboard");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: "Licence details saved. Verification status remains unchanged until independently reviewed.",
    savedAt: updated.updated_at as string,
  };
}

/**
 * Uploads or replaces a supporting licence document in the private
 * `compliance-documents` bucket using an unpredictable UUID filename.
 * Never makes documents public and never auto-verifies the pharmacy.
 */
export async function uploadLicenceDocumentAction(
  _prevState: LicenceActionState,
  formData: FormData
): Promise<LicenceActionState> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext({
      allowedRoles: ["owner", "manager"],
    });
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "Unable to verify authorization." };
  }

  const file = formData.get("document");
  if (!(file instanceof File) || file.size === 0) {
    return {
      status: "error",
      message: "Select a PDF, JPG, PNG, or WEBP document to upload.",
    };
  }

  if (file.size > MAX_LICENCE_FILE_BYTES) {
    return {
      status: "error",
      message: "File exceeds the 10 MB maximum upload limit.",
    };
  }

  const ext = MIME_TO_EXT[file.type];
  if (!ext) {
    return {
      status: "error",
      message: "Unsupported file type. Upload PDF, JPEG, PNG, or WEBP only.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Storage connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  // Read existing document path so we can clean it up after replacement
  const { data: current } = await supabase
    .from("pharmacies")
    .select("licence_document_path, licence_verification_status")
    .eq("id", pharmacyId)
    .single();

  const previousPath = (current?.licence_document_path as string | null) ?? null;
  const objectPath = `${pharmacyId}/licences/${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from(COMPLIANCE_BUCKET)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return {
      status: "error",
      message: "Unable to upload document to private storage. Please try again.",
    };
  }

  const updatePayload: {
    licence_document_path: string;
    licence_verification_status?: "pending_review";
  } = {
    licence_document_path: objectPath,
  };

  // Transition unverified -> pending_review when evidence is uploaded (never auto-verify!)
  if (current?.licence_verification_status === "unverified") {
    updatePayload.licence_verification_status = "pending_review";
  }

  const { data: updated, error: dbError } = await supabase
    .from("pharmacies")
    .update(updatePayload)
    .eq("id", pharmacyId)
    .select("updated_at")
    .single();

  if (dbError || !updated) {
    // Clean up orphaned object if DB update failed
    await supabase.storage.from(COMPLIANCE_BUCKET).remove([objectPath]);
    return {
      status: "error",
      message: "Document uploaded but failed to save reference. Please retry.",
    };
  }

  // Best-effort removal of previous document belonging strictly to this pharmacy
  if (
    previousPath &&
    previousPath.startsWith(`${pharmacyId}/licences/`) &&
    previousPath !== objectPath
  ) {
    await supabase.storage.from(COMPLIANCE_BUCKET).remove([previousPath]);
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: previousPath
      ? "LICENCE_DOCUMENT_REPLACED"
      : "LICENCE_DOCUMENT_UPLOADED",
    entity_type: "pharmacy",
    entity_id: pharmacyId,
    metadata: {
      mime_type: file.type,
      size_bytes: file.size,
      replaced_existing: Boolean(previousPath),
    },
  });

  revalidatePath("/admin/licence");
  revalidatePath("/admin/dashboard");

  return {
    status: "success",
    message: previousPath
      ? "Licence document replaced securely."
      : "Licence document uploaded securely.",
    savedAt: updated.updated_at as string,
  };
}

/**
 * Issues a short-lived signed URL (120 seconds) for the active pharmacy's own
 * licence document after verifying active membership and tenant path prefix.
 */
export async function getLicenceDocumentSignedUrlAction(): Promise<{
  ok: boolean;
  url?: string;
  error?: string;
}> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext();
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Authorization failed." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Storage connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: row, error: fetchError } = await supabase
    .from("pharmacies")
    .select("licence_document_path")
    .eq("id", pharmacyId)
    .single();

  const objectPath = (row?.licence_document_path as string | null) ?? null;

  if (fetchError || !objectPath) {
    return { ok: false, error: "No licence document has been uploaded yet." };
  }

  // Defense-in-depth prefix check preventing cross-tenant signed URL generation
  if (!objectPath.startsWith(`${pharmacyId}/`)) {
    return { ok: false, error: "Invalid document path for active pharmacy." };
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(COMPLIANCE_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (signError || !signed?.signedUrl) {
    return { ok: false, error: "Unable to generate temporary document link." };
  }

  return { ok: true, url: signed.signedUrl };
}
