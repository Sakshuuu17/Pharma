import { AdminShell } from "@/components/layout/admin-shell";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";

export default async function ProtectedAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const ctx = await requireAdminPageAccess();
  const active = ctx.activeMembership;

  return (
    <AdminShell
      activePharmacyId={active.pharmacy_id}
      activePharmacySlug={active.pharmacy.slug}
      pharmacyOptions={ctx.memberships.map((m) => ({
        pharmacyId: m.pharmacy_id,
        name: m.pharmacy.name,
        city: m.pharmacy.city,
        role: m.role,
      }))}
      userDisplayName={active.display_name ?? ctx.email ?? "Administrator"}
      userEmail={ctx.email}
      userRole={active.role}
    >
      {children}
    </AdminShell>
  );
}
