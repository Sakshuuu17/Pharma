import {
  LicenceManagementClient,
  type LicencePageData,
} from "@/components/licence/licence-management-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { getLicenceExpiryState } from "@/lib/licence/expiry";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminLicencePage() {
  const ctx = await requireAdminPageAccess();
  const { activeMembership } = ctx;
  const pharmacyId = activeMembership.pharmacy_id;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new Error("Supabase server client is not configured.");
  }

  const { data, error } = await supabase
    .from("pharmacies")
    .select(
      `id, slug, drug_licence_number, licence_type, licence_issued_at,
       licence_expires_at, licence_issuing_authority, licence_document_path,
       licence_verification_status, licence_verified_at, licence_is_published`
    )
    .eq("id", pharmacyId)
    .single();

  if (error || !data) {
    throw new Error("Unable to load drug licence details.");
  }

  const licence = data as LicencePageData;
  const expiry = getLicenceExpiryState(licence.licence_expires_at);
  const canEdit =
    activeMembership.role === "owner" || activeMembership.role === "manager";

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Storefront & Compliance"
        title="Drug Licence Management"
        description="Maintain drug licence metadata, upload private supporting documents, and control public disclosure."
      />

      <LicenceManagementClient
        licence={licence}
        expiry={expiry}
        canEdit={canEdit}
        role={activeMembership.role}
      />
    </div>
  );
}
