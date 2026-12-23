import { AdminPlaceholderView } from "@/components/layout/admin-placeholder-view";

export default function AdminSettingsPage() {
  return (
    <AdminPlaceholderView
      eyebrow="System"
      title="Settings"
      description="Manage storefront publication state, configurable regulatory profile metadata, team roles, and audit review."
      tableName="pharmacies · pharmacy_admins · audit_logs"
      plannedScope={[
        "Toggle storefront publication gate (is_published) with explicit confirmation.",
        "Inspect assigned team memberships (read-only for staff; owner view for owners).",
        "Configure regulatory_profile metadata keys for regional disclosure requirements.",
        "Review append-only audit_logs for recent administrative actions.",
      ]}
      disclosureNote="Administrator provisioning and role escalation are intentionally excluded from client-side self-registration."
    />
  );
}
