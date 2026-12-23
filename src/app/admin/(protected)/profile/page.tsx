import Link from "next/link";
import { ExternalLink } from "lucide-react";
import {
  PharmacyProfileForm,
  type PharmacyProfileFormData,
} from "@/components/profile/pharmacy-profile-form";
import { buttonStyles } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminProfilePage() {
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
      `id, slug, name, legal_name, tagline, description,
       phone, email, address_line1, address_line2, city, district, state, postal_code,
       is_published, licence_verification_status`
    )
    .eq("id", pharmacyId)
    .single();

  if (error || !data) {
    throw new Error("Unable to load pharmacy profile.");
  }

  const canEdit =
    activeMembership.role === "owner" || activeMembership.role === "manager";

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Storefront & Compliance"
        title="Pharmacy Profile"
        description="View and update your pharmacy's public identity, contact details, and street address."
        actions={
          <Link
            href={`/${data.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonStyles({ variant: "outline", size: "sm" })}
          >
            <span>Preview Storefront</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <PharmacyProfileForm
        profile={data as PharmacyProfileFormData}
        canEdit={canEdit}
        role={activeMembership.role}
      />
    </div>
  );
}
