import { AdminPlaceholderView } from "@/components/layout/admin-placeholder-view";

export default function AdminQrPage() {
  return (
    <AdminPlaceholderView
      eyebrow="Inventory & Disclosure"
      title="QR Code"
      description="Generate printable QR codes pointing directly to your pharmacy's public disclosure URL."
      tableName="pharmacies (slug)"
      plannedScope={[
        "Generate high-contrast QR codes referencing NEXT_PUBLIC_SITE_URL/[pharmacySlug].",
        "Provide print-friendly storefront counter placard layouts (SVG / PNG export).",
        "Warn administrators if the pharmacy storefront is not yet published.",
        "Ensure QR codes encode only public canonical URLs—never secrets or admin links.",
      ]}
      disclosureNote="QR destination pages respect RLS and expose only publicly approved information."
    />
  );
}
