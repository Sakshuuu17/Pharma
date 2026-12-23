"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AdminAuthorizationError,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pharmacistSchema } from "@/lib/validation/schemas";

const PHARMACIST_PHOTOS_BUCKET = "pharmacist-photos";
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const PHOTO_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PHOTO_MIME_ALLOWED_EXTENSIONS: Record<string, Set<string>> = {
  "image/jpeg": new Set(["jpg", "jpeg"]),
  "image/png": new Set(["png"]),
  "image/webp": new Set(["webp"]),
};

function detectImageMime(
  buffer: Buffer
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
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

function hasMatchingPhotoExtension(fileName: string, mimeType: string): boolean {
  const trimmed = fileName.trim();
  const dotIndex = trimmed.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    return false;
  }
  const ext = trimmed.slice(dotIndex + 1).toLowerCase();
  const allowed = PHOTO_MIME_ALLOWED_EXTENSIONS[mimeType];
  return allowed ? allowed.has(ext) : false;
}

export interface PharmacistActionState {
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

function parsePharmacistForm(formData: FormData) {
  return pharmacistSchema.safeParse({
    full_name: formData.get("full_name")?.toString() ?? "",
    registration_number: formData.get("registration_number")?.toString() ?? "",
    qualification: formData.get("qualification")?.toString() ?? "",
    state_council:
      formData.get("state_council")?.toString() ?? "Uttar Pradesh Pharmacy Council",
    registration_valid_until:
      formData.get("registration_valid_until")?.toString() ?? "",
    role_title: formData.get("role_title")?.toString() ?? "",
    duty_hours: formData.get("duty_hours")?.toString() ?? "",
    is_primary: formData.get("is_primary") === "on",
    is_published: formData.get("is_published") === "on",
  });
}

function collectFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !out[key]) {
      out[key] = issue.message;
    }
  }
  return out;
}

export async function createPharmacistAction(
  _prevState: PharmacistActionState,
  formData: FormData
): Promise<PharmacistActionState> {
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

  const parsed = parsePharmacistForm(formData);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: collectFieldErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { data: created, error } = await supabase
    .from("pharmacists")
    .insert({
      pharmacy_id: pharmacyId,
      full_name: parsed.data.full_name,
      registration_number: parsed.data.registration_number,
      qualification: toNullable(parsed.data.qualification),
      state_council: parsed.data.state_council,
      registration_valid_until: toNullable(parsed.data.registration_valid_until),
      role_title: toNullable(parsed.data.role_title),
      duty_hours: toNullable(parsed.data.duty_hours),
      is_primary: false,
      is_active: true,
      is_published: parsed.data.is_published,
    })
    .select("id, updated_at")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return {
        status: "error",
        message: "A pharmacist with this registration number already exists in this pharmacy.",
      };
    }
    return { status: "error", message: "Unable to add pharmacist." };
  }

  if (parsed.data.is_primary) {
    await supabase.rpc("set_primary_pharmacist", {
      target_pharmacy_id: pharmacyId,
      target_pharmacist_id: created.id,
    });
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PHARMACIST_CREATED",
    entity_type: "pharmacist",
    entity_id: created.id,
    metadata: {
      is_primary: parsed.data.is_primary,
      is_published: parsed.data.is_published,
    },
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: "Pharmacist added successfully.",
    savedAt: created.updated_at as string,
  };
}

export async function updatePharmacistAction(
  _prevState: PharmacistActionState,
  formData: FormData
): Promise<PharmacistActionState> {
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

  const idParsed = z.string().uuid().safeParse(formData.get("id"));
  if (!idParsed.success) {
    return { status: "error", message: "Invalid pharmacist identifier." };
  }

  const parsed = parsePharmacistForm(formData);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: collectFieldErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { data: updated, error } = await supabase
    .from("pharmacists")
    .update({
      full_name: parsed.data.full_name,
      registration_number: parsed.data.registration_number,
      qualification: toNullable(parsed.data.qualification),
      state_council: parsed.data.state_council,
      registration_valid_until: toNullable(parsed.data.registration_valid_until),
      role_title: toNullable(parsed.data.role_title),
      duty_hours: toNullable(parsed.data.duty_hours),
      is_published: parsed.data.is_published,
    })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .select("id, updated_at")
    .single();

  if (error || !updated) {
    if (error?.code === "23505") {
      return {
        status: "error",
        message: "Another pharmacist already uses this registration number.",
      };
    }
    return { status: "error", message: "Unable to update pharmacist." };
  }

  if (parsed.data.is_primary) {
    await supabase.rpc("set_primary_pharmacist", {
      target_pharmacy_id: pharmacyId,
      target_pharmacist_id: updated.id,
    });
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PHARMACIST_UPDATED",
    entity_type: "pharmacist",
    entity_id: updated.id,
    metadata: { is_published: parsed.data.is_published },
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: "Pharmacist details updated.",
    savedAt: updated.updated_at as string,
  };
}

export async function setPrimaryPharmacistAction(
  pharmacistId: string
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

  const idParsed = z.string().uuid().safeParse(pharmacistId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid pharmacist identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { error } = await supabase.rpc("set_primary_pharmacist", {
    target_pharmacy_id: pharmacyId,
    target_pharmacist_id: idParsed.data,
  });

  if (error) {
    return { ok: false, error: "Unable to assign primary pharmacist." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PHARMACIST_SET_PRIMARY",
    entity_type: "pharmacist",
    entity_id: idParsed.data,
    metadata: {},
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return { ok: true };
}

export async function setPharmacistActiveAction(
  pharmacistId: string,
  isActive: boolean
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

  const idParsed = z.string().uuid().safeParse(pharmacistId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid pharmacist identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  // Deactivating clears primary & published flags so inactive pharmacists
  // never remain designated primary or publicly visible.
  const payload = isActive
    ? { is_active: true }
    : { is_active: false, is_primary: false, is_published: false };

  const { error } = await supabase
    .from("pharmacists")
    .update(payload)
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (error) {
    return { ok: false, error: "Unable to update pharmacist status." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: isActive ? "PHARMACIST_REACTIVATED" : "PHARMACIST_DEACTIVATED",
    entity_type: "pharmacist",
    entity_id: idParsed.data,
    metadata: {},
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return { ok: true };
}

export async function uploadPharmacistPhotoAction(
  _prevState: PharmacistActionState,
  formData: FormData
): Promise<PharmacistActionState> {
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

  const idParsed = z.string().uuid().safeParse(formData.get("id"));
  if (!idParsed.success) {
    return { status: "error", message: "Invalid pharmacist identifier." };
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Select a JPEG, PNG, or WEBP image." };
  }

  if (file.size > MAX_PHOTO_BYTES) {
    return { status: "error", message: "Image exceeds the 2 MB maximum limit." };
  }

  const ext = PHOTO_MIME_TO_EXT[file.type];
  if (!ext) {
    return {
      status: "error",
      message: "Unsupported image type. Upload JPEG, PNG, or WEBP only.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Storage connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { data: current } = await supabase
    .from("pharmacists")
    .select("photo_storage_path")
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .single();

  if (!current) {
    return { status: "error", message: "Pharmacist not found." };
  }

  const previousPath = (current.photo_storage_path as string | null) ?? null;
  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMime(buffer);
  if (!detectedMime || detectedMime !== file.type) {
    return {
      status: "error",
      message: "File content does not match a valid JPEG, PNG, or WEBP image.",
    };
  }
  if (file.name && !hasMatchingPhotoExtension(file.name, detectedMime)) {
    return {
      status: "error",
      message: "File extension does not match the image format.",
    };
  }

  const objectPath = `${pharmacyId}/${idParsed.data}/${randomUUID()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(PHARMACIST_PHOTOS_BUCKET)
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return { status: "error", message: "Unable to upload photograph." };
  }

  const { data: updated, error: dbError } = await supabase
    .from("pharmacists")
    .update({ photo_storage_path: objectPath })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .select("updated_at")
    .single();

  if (dbError || !updated) {
    await supabase.storage.from(PHARMACIST_PHOTOS_BUCKET).remove([objectPath]);
    return { status: "error", message: "Unable to save photograph reference." };
  }

  if (
    previousPath &&
    previousPath.startsWith(`${pharmacyId}/${idParsed.data}/`) &&
    previousPath !== objectPath
  ) {
    const { error: cleanupError } = await supabase.storage
      .from(PHARMACIST_PHOTOS_BUCKET)
      .remove([previousPath]);

    if (cleanupError) {
      await supabase.from("audit_logs").insert({
        pharmacy_id: pharmacyId,
        actor_user_id: ctx.userId,
        action: "PHARMACIST_PHOTO_CLEANUP_FAILED",
        entity_type: "pharmacist",
        entity_id: idParsed.data,
        metadata: { orphaned_path: previousPath },
      });
    }
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PHARMACIST_PHOTO_UPDATED",
    entity_type: "pharmacist",
    entity_id: idParsed.data,
    metadata: { mime_type: file.type, size_bytes: file.size },
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return {
    status: "success",
    message: "Photograph updated.",
    savedAt: updated.updated_at as string,
  };
}

export async function removePharmacistPhotoAction(
  pharmacistId: string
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

  const idParsed = z.string().uuid().safeParse(pharmacistId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid pharmacist identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Storage connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const pharmacySlug = ctx.activeMembership.pharmacy.slug;

  const { data: current } = await supabase
    .from("pharmacists")
    .select("photo_storage_path")
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .single();

  if (!current) {
    return { ok: false, error: "Pharmacist not found." };
  }

  const previousPath = (current.photo_storage_path as string | null) ?? null;
  if (!previousPath) {
    return { ok: true };
  }

  const { error: dbError } = await supabase
    .from("pharmacists")
    .update({ photo_storage_path: null })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (dbError) {
    return { ok: false, error: "Unable to clear photograph reference." };
  }

  if (previousPath.startsWith(`${pharmacyId}/${idParsed.data}/`)) {
    const { error: cleanupError } = await supabase.storage
      .from(PHARMACIST_PHOTOS_BUCKET)
      .remove([previousPath]);

    if (cleanupError) {
      await supabase.from("audit_logs").insert({
        pharmacy_id: pharmacyId,
        actor_user_id: ctx.userId,
        action: "PHARMACIST_PHOTO_CLEANUP_FAILED",
        entity_type: "pharmacist",
        entity_id: idParsed.data,
        metadata: { orphaned_path: previousPath },
      });
    }
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "PHARMACIST_PHOTO_REMOVED",
    entity_type: "pharmacist",
    entity_id: idParsed.data,
    metadata: {},
  });

  revalidatePath("/admin/pharmacists");
  revalidatePath(`/${pharmacySlug}`);

  return { ok: true };
}
