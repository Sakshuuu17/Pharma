import {
  MedicinesClient,
  type BatchRow,
  type MedicineRow,
} from "@/components/medicines/medicines-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminMedicinesPage() {
  const ctx = await requireAdminPageAccess();
  const { activeMembership } = ctx;
  const pharmacyId = activeMembership.pharmacy_id;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new Error("Supabase server client is not configured.");
  }

  const [{ data: medRows, error: medError }, { data: batchRows }] =
    await Promise.all([
      supabase
        .from("medicines")
        .select(
          `id, name, generic_name, manufacturer, dosage_form, strength,
           pack_size, category, description, sku, schedule_tag,
           availability_status, quantity_note, reorder_threshold, mrp_inr,
           is_active, is_published`
        )
        .eq("pharmacy_id", pharmacyId)
        .order("is_active", { ascending: false })
        .order("name", { ascending: true }),
      supabase
        .from("medicine_batches")
        .select("id, medicine_id, batch_number, expiry_date, quantity, is_active")
        .eq("pharmacy_id", pharmacyId)
        .order("expiry_date", { ascending: true }),
    ]);

  if (medError) {
    throw new Error("Unable to load medicine inventory.");
  }

  const batchesByMed = new Map<string, BatchRow[]>();
  for (const b of batchRows ?? []) {
    const medId = b.medicine_id as string;
    const list = batchesByMed.get(medId) ?? [];
    list.push({
      id: b.id as string,
      medicine_id: medId,
      batch_number: b.batch_number as string,
      expiry_date: (b.expiry_date as string | null) ?? null,
      quantity: Number(b.quantity),
      is_active: Boolean(b.is_active),
    });
    batchesByMed.set(medId, list);
  }

  const medicines: MedicineRow[] = (medRows ?? []).map((m) => ({
    id: m.id as string,
    name: m.name as string,
    generic_name: (m.generic_name as string | null) ?? null,
    manufacturer: (m.manufacturer as string | null) ?? null,
    dosage_form: (m.dosage_form as string | null) ?? null,
    strength: (m.strength as string | null) ?? null,
    pack_size: (m.pack_size as string | null) ?? null,
    category: (m.category as string | null) ?? null,
    description: (m.description as string | null) ?? null,
    sku: (m.sku as string | null) ?? null,
    schedule_tag: (m.schedule_tag as string | null) ?? null,
    availability_status: m.availability_status as string,
    quantity_note: (m.quantity_note as string | null) ?? null,
    reorder_threshold:
      m.reorder_threshold !== null ? Number(m.reorder_threshold) : null,
    mrp_inr: m.mrp_inr !== null ? Number(m.mrp_inr) : null,
    is_active: Boolean(m.is_active),
    is_published: Boolean(m.is_published),
    batches: batchesByMed.get(m.id as string) ?? [],
  }));

  const canManage =
    activeMembership.role === "owner" || activeMembership.role === "manager";

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Inventory & Disclosure"
        title="Medicine Inventory"
        description="Manage your private medicine catalogue, batch quantities, and expiry dates. Nothing here is published publicly until Phase 3E stock publication."
      />

      <MedicinesClient
        medicines={medicines}
        canManage={canManage}
        role={activeMembership.role}
      />
    </div>
  );
}
