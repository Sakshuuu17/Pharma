import Link from "next/link";
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FileText,
  Package,
  QrCode,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";

const upcomingModules = [
  {
    title: "Pharmacy Profile",
    href: "/admin/profile",
    description: "Store identity, address, operating hours, and logo branding.",
    icon: Building2,
  },
  {
    title: "Licence Details",
    href: "/admin/licence",
    description: "Drug licence metadata, document upload, and review status.",
    icon: ShieldCheck,
  },
  {
    title: "Pharmacists",
    href: "/admin/pharmacists",
    description:
      "State council registrations, duty hours, and primary designation.",
    icon: UserCheck,
  },
  {
    title: "Inventory",
    href: "/admin/inventory",
    description: "Pharmacy-scoped medicine catalogue and availability records.",
    icon: Package,
  },
  {
    title: "Stock Updates",
    href: "/admin/stock-updates",
    description:
      "Timestamped stock availability snapshots approved for publication.",
    icon: ClipboardCheck,
  },
  {
    title: "QR Code",
    href: "/admin/qr",
    description: "Printable counter QR placards linking to your public storefront.",
    icon: QrCode,
  },
];

export default async function AdminDashboardPage() {
  const ctx = await requireAdminPageAccess();
  const { activeMembership } = ctx;
  const pharmacy = activeMembership.pharmacy;

  const completionChecks = [
    { label: "Pharmacy name", done: Boolean(pharmacy.name) },
    { label: "Tagline", done: Boolean(pharmacy.tagline) },
    { label: "Phone number", done: Boolean(pharmacy.phone) },
    { label: "Email address", done: Boolean(pharmacy.email) },
    { label: "Street address", done: Boolean(pharmacy.address_line1) },
    { label: "City", done: Boolean(pharmacy.city) },
    { label: "Drug licence number", done: Boolean(pharmacy.drug_licence_number) },
  ];

  const completedCount = completionChecks.filter((c) => c.done).length;
  const completionPercent = Math.round(
    (completedCount / completionChecks.length) * 100
  );

  const verificationTone =
    pharmacy.licence_verification_status === "verified"
      ? "verified"
      : pharmacy.licence_verification_status === "rejected"
        ? "danger"
        : "pending";

  const verificationLabel =
    pharmacy.licence_verification_status === "verified"
      ? "Licence Verified"
      : pharmacy.licence_verification_status === "pending_review"
        ? "Pending Review"
        : pharmacy.licence_verification_status === "rejected"
          ? "Rejected"
          : "Unverified";

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Overview"
        title={`Welcome back, ${activeMembership.display_name ?? ctx.email ?? "Administrator"}`}
        description="Manage your active pharmacy workspace and review disclosure readiness."
        actions={
          <StatusBadge tone="neutral">Role: {activeMembership.role}</StatusBadge>
        }
      />

      {/* Selected Pharmacy Summary + Profile Completion */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="border-t-2 border-t-forest lg:col-span-2">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle className="text-lg">{pharmacy.name}</CardTitle>
                <CardDescription className="mt-0 text-[13px]">
                  {pharmacy.tagline ?? "No tagline recorded yet."}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone={verificationTone}>
                  {verificationLabel}
                </StatusBadge>
                <StatusBadge tone={pharmacy.is_published ? "published" : "entered"}>
                  {pharmacy.is_published ? "Public" : "Draft"}
                </StatusBadge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-5 text-xs sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-ink-secondary">Public Storefront URL</p>
              <Link
                href={`/${pharmacy.slug}`}
                className="inline-flex items-center gap-1 font-medium text-forest hover:underline"
              >
                <span>/{pharmacy.slug}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="space-y-1">
              <p className="text-ink-secondary">Location</p>
              <p className="font-medium text-ink">
                {pharmacy.city
                  ? `${pharmacy.city}, ${pharmacy.state}`
                  : pharmacy.state}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-ink-secondary">Drug Licence Number</p>
              <p className="font-medium text-ink">
                {pharmacy.drug_licence_number ?? "Not entered"}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-ink-secondary">Memberships Assigned</p>
              <p className="font-medium text-ink">
                {ctx.memberships.length}{" "}
                {ctx.memberships.length === 1 ? "pharmacy" : "pharmacies"}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-forest" />
                <span>Profile Completion</span>
              </CardTitle>
              <span className="text-sm font-semibold tabular-nums text-forest">
                {completionPercent}%
              </span>
            </div>
            <CardDescription>
              {completedCount} of {completionChecks.length} core fields populated
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-2 w-full overflow-hidden rounded-sm border border-line bg-background">
              <div
                className="h-full bg-forest transition-all"
                style={{ width: `${completionPercent}%` }}
              />
            </div>
            <ul className="space-y-2 text-xs">
              {completionChecks.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between text-ink-secondary"
                >
                  <span>{item.label}</span>
                  <span
                    className={
                      item.done
                        ? "font-medium text-forest"
                        : "text-ink-secondary/80"
                    }
                  >
                    {item.done ? "Recorded" : "Missing"}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Upcoming Module Empty States */}
      <section className="space-y-4">
        <div className="border-b border-line pb-2.5">
          <h2 className="text-sm font-semibold text-ink">Workspace Modules</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Authentication and multi-tenant workspace selection are live. Operational modules will be enabled in Phase 3.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {upcomingModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                className="group flex flex-col justify-between rounded-md border border-line bg-surface p-5 transition-colors hover:border-line-strong"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-background text-forest">
                      <Icon className="h-4 w-4" />
                    </div>
                    <StatusBadge tone="entered">Phase 3</StatusBadge>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-ink transition-colors group-hover:text-forest">
                    {mod.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {mod.description}
                  </p>
                </div>

                <div className="mt-4 inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary transition-colors group-hover:text-forest">
                  <span>View planned scope</span>
                  <ArrowRight className="h-3 w-3" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
