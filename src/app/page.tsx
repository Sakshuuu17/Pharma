import Link from "next/link";
import { ArrowRight, Building2, Database, FileCheck2, Lock, QrCode, ShieldCheck } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { marketingNavItems } from "@/lib/navigation";

const disclosureSteps = [
  {
    badge: "01 · Entered",
    tone: "entered" as const,
    accent: "border-t-line-strong",
    title: "Administrator Input",
    description:
      "Details entered by an authorized pharmacy administrator are saved privately with an unverified status and attributed to the actor.",
  },
  {
    badge: "02 · Verified",
    tone: "pending" as const,
    accent: "border-t-[#9b7a2f]",
    title: "Document Review",
    description:
      "Records checked against supporting documents stored in private Supabase Storage carry explicit reviewer timestamps and status tracking.",
  },
  {
    badge: "03 · Published",
    tone: "published" as const,
    accent: "border-t-forest",
    title: "Public Storefront",
    description:
      "Only fields and stock snapshots explicitly approved for publication appear on the pharmacy's public page and QR destination.",
  },
];

const architectureItems = [
  {
    icon: Building2,
    title: "Multi-Tenant Isolation",
    description:
      "Every pharmacy operates under a unique pharmacy_id and public slug. All records—profiles, licences, pharmacists, medicines, and publications—are scoped to that tenant.",
  },
  {
    icon: Lock,
    title: "Supabase RLS Enforcement",
    description:
      "Row Level Security restricts administrative access strictly to authorized pharmacy memberships. Public visitors can only read explicitly published records.",
  },
  {
    icon: FileCheck2,
    title: "Configurable Disclosure Model",
    description:
      "Supports configurable regulatory metadata intended for Uttar Pradesh FSDA disclosure workflows without hardcoding unverified legal mandates or claiming certification.",
  },
  {
    icon: Database,
    title: "Immutable Audit Trail",
    description:
      "Administrative updates and publication actions are recorded in an append-only audit_logs table linked to the actor and pharmacy.",
  },
  {
    icon: ShieldCheck,
    title: "Trusted Admin Onboarding",
    description:
      "No open self-registration for pharmacy administrators. Membership provisioning is restricted to a trusted server-side workflow.",
  },
  {
    icon: QrCode,
    title: "Dedicated Public Storefront",
    description:
      "Each pharmacy receives a clean, mobile-first public disclosure page at /[pharmacySlug] designed for direct QR code access inside the store.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-ink">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-forest text-xs font-semibold text-white">
              P
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-ink sm:text-[15px]">
                PharmaSite
              </span>
              <span className="hidden text-xs text-ink-secondary sm:inline">
                by VinayakAI
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 md:flex">
            {marketingNavItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <Link
            href="/admin"
            className={buttonStyles({ variant: "primary", size: "sm" })}
          >
            Admin Console
          </Link>
        </div>
      </header>

      <main>
        {/* Editorial Hero */}
        <section className="border-b border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-12 lg:items-end lg:px-8 lg:py-20">
            <div className="space-y-5 lg:col-span-8">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-forest">
                Multi-Tenant Pharmacy Platform · India
              </p>
              <h1 className="max-w-3xl text-3xl font-semibold leading-[1.15] tracking-tight text-ink sm:text-4xl">
                Structured public disclosures and private operations for modern retail pharmacies.
              </h1>
              <p className="max-w-2xl text-[15px] leading-relaxed text-ink-secondary sm:text-base">
                PharmaSite by VinayakAI gives every participating pharmacy an isolated public storefront at{" "}
                <code className="rounded-sm border border-line bg-background px-1.5 py-0.5 text-[13px] text-ink">
                  /[pharmacySlug]
                </code>{" "}
                and a dedicated administration console—built on Next.js, TypeScript, and Supabase Row Level Security.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href="/arogya-medical-lucknow"
                  className={buttonStyles({ variant: "primary", size: "lg" })}
                >
                  <span>Inspect Public Storefront</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/admin"
                  className={buttonStyles({ variant: "outline", size: "lg" })}
                >
                  Admin Console
                </Link>
              </div>
            </div>

            <div className="rounded-md border border-line border-t-2 border-t-forest bg-background p-5 lg:col-span-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-secondary">
                  Current Status
                </p>
                <StatusBadge tone="verified">Active</StatusBadge>
              </div>
              <p className="mt-3 text-base font-semibold tracking-tight text-ink">
                Phase 2: Auth &amp; Admin Foundation
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                Multi-tenant authentication, server-side membership checks, PostgreSQL RLS, private storage policies, and the admin workspace shell are implemented and verified. Operational modules begin in Phase 3.
              </p>
            </div>
          </div>
        </section>

        {/* Disclosure Lifecycle Section */}
        <section id="disclosure-model" className="border-b border-line bg-background">
          <div className="mx-auto max-w-6xl px-5 py-14 lg:px-8 lg:py-16">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-forest">
                Disclosure Integrity
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Clear separation between entered, verified, and published records.
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Regulatory disclosure requirements (including those reportedly issued by the Uttar Pradesh FSDA) must be treated as configurable inputs. PharmaSite never conflates self-entered data with verified or government-certified status.
              </p>
            </div>

            <div className="mt-9 grid gap-5 md:grid-cols-3">
              {disclosureSteps.map((step) => (
                <Card key={step.title} className={`border-t-2 ${step.accent}`}>
                  <CardHeader>
                    <StatusBadge tone={step.tone}>{step.badge}</StatusBadge>
                    <CardTitle className="mt-3 text-[15px]">
                      {step.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="mt-0 text-[13px] leading-relaxed">
                      {step.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Architecture Grid */}
        <section id="architecture" className="bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-14 lg:px-8 lg:py-16">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-forest">
                System Architecture
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Engineered for repeatable multi-pharmacy deployment.
              </h2>
            </div>

            <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {architectureItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-md border border-line bg-background p-5 transition-colors hover:border-line-strong"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-surface text-forest">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-background">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-7 text-xs text-ink-secondary sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <p className="font-medium text-ink">
            PharmaSite <span className="font-normal text-ink-secondary">by VinayakAI</span>
          </p>
          <p>
            Informational platform only · Does not imply government certification or legal approval.
          </p>
        </div>
      </footer>
    </div>
  );
}
