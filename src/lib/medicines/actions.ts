"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AdminAuthorizationError,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  medicineBatchSchema,
  medicineSchema,
} from "@/lib/validation/schemas";

export interface MedicineActionState {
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

function collectErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !out[key]) {
      out[key] = issue.message;
    }
  }
  return out;
}

function parseMedicineForm(formData: FormData) {
  return medicineSchema.safeParse({
    name: formData.get("name")?.toString() ?? "",
    generic_name: formData.get("generic_name")?.toString() ?? "",
    manufacturer: formData.get("manufacturer")?.toString() ?? "",
    dosage_form: formData.get("dosage_form")?.toString() ?? "",
    strength: formData.get("strength")?.toString() ?? "",
    pack_size: formData.get("pack_size")?.toString() ?? "",
    category: formData.get("category")?.toString() ?? "",
    description: formData.get("description")?.toString() ?? "",
    sku: formData.get("sku")?.toString() ?? "",
    schedule_tag: formData.get("schedule_tag")?.toString() ?? "",
    availability_status:
      formData.get("availability_status")?.toString() || "in_stock",
    quantity_note: formData.get("quantity_note")?.toString() ?? "",
    reorder_threshold: formData.get("reorder_threshold")?.toString() ?? "",
    mrp_inr: formData.get("mrp_inr")?.toString() ?? "",
  });
}

/**
 * Adds a medicine to the active pharmacy's private inventory.
 * Explicitly sets `is_published = false` — inventory creation never publishes
 * records to the public storefront (publication is reserved for Phase 3E).
 */
export async function createMedicineAction(
  _prevState: MedicineActionState,
  formData: FormData
): Promise<MedicineActionState> {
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

  const parsed = parseMedicineForm(formData);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: collectErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: created, error } = await supabase
    .from("medicines")
    .insert({
      pharmacy_id: pharmacyId,
      name: parsed.data.name,
      generic_name: toNullable(parsed.data.generic_name),
      manufacturer: toNullable(parsed.data.manufacturer),
      dosage_form: toNullable(parsed.data.dosage_form),
      strength: toNullable(parsed.data.strength),
      pack_size: toNullable(parsed.data.pack_size),
      category: toNullable(parsed.data.category),
      description: toNullable(parsed.data.description),
      sku: toNullable(parsed.data.sku),
      schedule_tag: toNullable(parsed.data.schedule_tag),
      availability_status: parsed.data.availability_status,
      quantity_note: toNullable(parsed.data.quantity_note),
      reorder_threshold: parsed.data.reorder_threshold ?? null,
      mrp_inr: parsed.data.mrp_inr ?? null,
      is_active: true,
      is_published: false,
    })
    .select("id, updated_at")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return {
        status: "error",
        message: "A medicine with this SKU already exists in your pharmacy.",
      };
    }
    return { status: "error", message: "Unable to add medicine." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "MEDICINE_CREATED",
    entity_type: "medicine",
    entity_id: created.id,
    metadata: { name: parsed.data.name, category: toNullable(parsed.data.category) },
  });

  revalidatePath("/admin/medicines");

  return {
    status: "success",
    message: "Medicine added to private inventory.",
    savedAt: created.updated_at as string,
  };
}

/**
 * Updates medicine details for the active pharmacy. Never modifies `pharmacy_id`,
 * `verification_status`, or `is_published`.
 */
export async function updateMedicineAction(
  _prevState: MedicineActionState,
  formData: FormData
): Promise<MedicineActionState> {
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
    return { status: "error", message: "Invalid medicine identifier." };
  }

  const parsed = parseMedicineForm(formData);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: collectErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: updated, error } = await supabase
    .from("medicines")
    .update({
      name: parsed.data.name,
      generic_name: toNullable(parsed.data.generic_name),
      manufacturer: toNullable(parsed.data.manufacturer),
      dosage_form: toNullable(parsed.data.dosage_form),
      strength: toNullable(parsed.data.strength),
      pack_size: toNullable(parsed.data.pack_size),
      category: toNullable(parsed.data.category),
      description: toNullable(parsed.data.description),
      sku: toNullable(parsed.data.sku),
      schedule_tag: toNullable(parsed.data.schedule_tag),
      availability_status: parsed.data.availability_status,
      quantity_note: toNullable(parsed.data.quantity_note),
      reorder_threshold: parsed.data.reorder_threshold ?? null,
      mrp_inr: parsed.data.mrp_inr ?? null,
    })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .select("id, updated_at")
    .single();

  if (error || !updated) {
    if (error?.code === "23505") {
      return {
        status: "error",
        message: "Another medicine already uses this SKU.",
      };
    }
    return { status: "error", message: "Unable to update medicine." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "MEDICINE_UPDATED",
    entity_type: "medicine",
    entity_id: updated.id,
    metadata: { name: parsed.data.name },
  });

  revalidatePath("/admin/medicines");

  return {
    status: "success",
    message: "Medicine details updated.",
    savedAt: updated.updated_at as string,
  };
}

export async function setMedicineActiveAction(
  medicineId: string,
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

  const idParsed = z.string().uuid().safeParse(medicineId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid medicine identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;
  const payload = isActive
    ? { is_active: true }
    : { is_active: false, availability_status: "out_of_stock", is_published: false };

  const { error } = await supabase
    .from("medicines")
    .update(payload)
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (error) {
    return { ok: false, error: "Unable to update medicine status." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: isActive ? "MEDICINE_REACTIVATED" : "MEDICINE_DEACTIVATED",
    entity_type: "medicine",
    entity_id: idParsed.data,
    metadata: {},
  });

  revalidatePath("/admin/medicines");
  return { ok: true };
}

/**
 * Toggles whether an active medicine is eligible to be included in weekly
 * stock publications. Does NOT expose live quantities publicly.
 * Strictly restricted to `owner` and `manager` roles.
 */
export async function setMedicinePublishedAction(
  medicineId: string,
  isPublished: boolean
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

  const idParsed = z.string().uuid().safeParse(medicineId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid medicine identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: med } = await supabase
    .from("medicines")
    .select("is_active")
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .single();

  if (!med) {
    return { ok: false, error: "Medicine not found." };
  }

  if (isPublished && !med.is_active) {
    return {
      ok: false,
      error: "Inactive medicines cannot be approved for public stock publication.",
    };
  }

  const { error } = await supabase
    .from("medicines")
    .update({ is_published: isPublished })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (error) {
    return { ok: false, error: "Unable to update publication eligibility." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "MEDICINE_PUBLICATION_UPDATED",
    entity_type: "medicine",
    entity_id: idParsed.data,
    metadata: { is_published: isPublished },
  });

  revalidatePath("/admin/medicines");
  revalidatePath("/admin/stock-updates");
  return { ok: true };
}

export async function createMedicineBatchAction(
  _prevState: MedicineActionState,
  formData: FormData
): Promise<MedicineActionState> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext();
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof AdminAuthorizationError
          ? error.message
          : "Authorization failed.",
    };
  }

  const medIdParsed = z.string().uuid().safeParse(formData.get("medicine_id"));
  if (!medIdParsed.success) {
    return { status: "error", message: "Invalid medicine identifier." };
  }

  const parsed = medicineBatchSchema.safeParse({
    batch_number: formData.get("batch_number")?.toString() ?? "",
    expiry_date: formData.get("expiry_date")?.toString() ?? "",
    quantity: formData.get("quantity")?.toString() ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid batch details.",
      fieldErrors: collectErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "error", message: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: created, error } = await supabase
    .from("medicine_batches")
    .insert({
      pharmacy_id: pharmacyId,
      medicine_id: medIdParsed.data,
      batch_number: parsed.data.batch_number,
      expiry_date: toNullable(parsed.data.expiry_date),
      quantity: parsed.data.quantity,
      is_active: true,
    })
    .select("id, updated_at")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return {
        status: "error",
        message: "This batch number already exists for this medicine.",
      };
    }
    return { status: "error", message: "Unable to add batch." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "BATCH_CREATED",
    entity_type: "medicine_batch",
    entity_id: created.id,
    metadata: {
      medicine_id: medIdParsed.data,
      batch_number: parsed.data.batch_number,
      quantity: parsed.data.quantity,
    },
  });

  revalidatePath("/admin/medicines");
  return {
    status: "success",
    message: "Batch added.",
    savedAt: created.updated_at as string,
  };
}

export async function updateBatchQuantityAction(
  batchId: string,
  newQuantity: number
): Promise<{ ok: boolean; error?: string }> {
  let ctx;
  try {
    ctx = await getAuthorizedAdminContext();
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof AdminAuthorizationError
          ? error.message
          : "Authorization failed.",
    };
  }

  const idParsed = z.string().uuid().safeParse(batchId);
  const qtyParsed = z.number().int().nonnegative().safeParse(newQuantity);
  if (!idParsed.success || !qtyParsed.success) {
    return { ok: false, error: "Quantity must be a non-negative whole number." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { data: before } = await supabase
    .from("medicine_batches")
    .select("quantity, batch_number")
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId)
    .single();

  if (!before) {
    return { ok: false, error: "Batch not found." };
  }

  const { error } = await supabase
    .from("medicine_batches")
    .update({ quantity: qtyParsed.data })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (error) {
    return { ok: false, error: "Unable to update batch quantity." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: "BATCH_QUANTITY_UPDATED",
    entity_type: "medicine_batch",
    entity_id: idParsed.data,
    metadata: {
      batch_number: before.batch_number,
      previous_quantity: before.quantity,
      new_quantity: qtyParsed.data,
    },
  });

  revalidatePath("/admin/medicines");
  return { ok: true };
}

export async function setBatchActiveAction(
  batchId: string,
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

  const idParsed = z.string().uuid().safeParse(batchId);
  if (!idParsed.success) {
    return { ok: false, error: "Invalid batch identifier." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: "Database connection is not configured." };
  }

  const pharmacyId = ctx.activeMembership.pharmacy_id;

  const { error } = await supabase
    .from("medicine_batches")
    .update({ is_active: isActive })
    .eq("id", idParsed.data)
    .eq("pharmacy_id", pharmacyId);

  if (error) {
    return { ok: false, error: "Unable to update batch status." };
  }

  await supabase.from("audit_logs").insert({
    pharmacy_id: pharmacyId,
    actor_user_id: ctx.userId,
    action: isActive ? "BATCH_REACTIVATED" : "BATCH_DEACTIVATED",
    entity_type: "medicine_batch",
    entity_id: idParsed.data,
    metadata: {},
  });

  revalidatePath("/admin/medicines");
  return { ok: true };
}
