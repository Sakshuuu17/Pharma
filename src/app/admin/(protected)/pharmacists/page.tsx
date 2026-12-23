import {
  PharmacistsClient,
  type PharmacistRow,
} from "@/components/pharmacists/pharmacists-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminPharmacistsPage() {
  const ctx = await requireAdminPageAccess();
  const { activeMembership } = ctx;
  const pharmacyId = activeMembership.pharmacy_id;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new Error("Supabase server client is not configured.");
  }

  const { data, error } = await supabase
    .from("pharmacists")
    .select(
      `id, full_name, registration_number, qualification, state_council,
       registration_valid_until, role_title, duty_hours, is_primary, is_active,
       photo_storage_path, verification_status, is_published`
    )
    .eq("pharmacy_id", pharmacyId)
    .order("is_active", { ascending: false })
    .order("is_primary", { ascending: false })
    .order("full_name", { ascending: true });

  if (error) {
    throw new Error("Unable to load pharmacists.");
  }

  const rows: PharmacistRow[] = await Promise.all(
    (data ?? []).map(async (row) => {
      const photoPath = (row.photo_storage_path as string | null) ?? null;
      let photoUrl: string | null = null;
      if (photoPath) {
        // Short-lived (5 min) signed preview URL for authorized admins only.
        const { data: signed } = await supabase.storage
          .from("pharmacist-photos")
          .createSignedUrl(photoPath, 300);
        photoUrl = signed?.signedUrl ?? null;
      }

      return {
        id: row.id as string,
        full_name: row.full_name as string,
        registration_number: row.registration_number as string,
        qualification: (row.qualification as string | null) ?? null,
        state_council: row.state_council as string,
        registration_valid_until:
          (row.registration_valid_until as string | null) ?? null,
        role_title: (row.role_title as string | null) ?? null,
        duty_hours: (row.duty_hours as string | null) ?? null,
        is_primary: Boolean(row.is_primary),
        is_active: Boolean(row.is_active),
        photo_storage_path: photoPath,
        photo_url: photoUrl,
        verification_status: row.verification_status as string,
        is_published: Boolean(row.is_published),
      };
    })
  );

  const canEdit =
    activeMembership.role === "owner" || activeMembership.role === "manager";

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Storefront & Compliance"
        title="Registered Pharmacists"
        description="Maintain pharmacist registrations, primary designation, approved photographs, and public visibility."
      />

      <PharmacistsClient
        pharmacists={rows}
        canEdit={canEdit}
        role={activeMembership.role}
      />
    </div>
  );
}
