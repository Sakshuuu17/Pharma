"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ClipboardCheck,
  ExternalLink,
  LayoutDashboard,
  Menu,
  Package,
  QrCode,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import {
  PharmacySelector,
  type PharmacyOption,
} from "@/components/layout/pharmacy-selector";
import { AccountMenu } from "@/components/layout/account-menu";
import { adminNavSections } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  "/admin/dashboard": LayoutDashboard,
  "/admin/profile": Building2,
  "/admin/licence": ShieldCheck,
  "/admin/pharmacists": UserCheck,
  "/admin/medicines": Package,
  "/admin/stock-updates": ClipboardCheck,
  "/admin/qr": QrCode,
  "/admin/settings": Settings,
};

export interface AdminShellProps {
  children: React.ReactNode;
  activePharmacyId: string;
  activePharmacySlug: string;
  pharmacyOptions: PharmacyOption[];
  userDisplayName: string;
  userEmail: string | null;
  userRole: string;
}

export function AdminShell({
  children,
  activePharmacyId,
  activePharmacySlug,
  pharmacyOptions,
  userDisplayName,
  userEmail,
  userRole,
}: AdminShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-15 items-center justify-between border-b border-line px-5">
        <Link
          href="/admin/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-forest text-xs font-semibold text-white">
            P
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold tracking-tight text-ink">
              PharmaSite
            </span>
            <span className="text-[11px] text-ink-secondary">
              Admin Console
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-sm p-1 text-ink-secondary hover:bg-background lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {adminNavSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-ink-secondary">
              {section.title}
            </p>
            {section.items.map((item) => {
              const Icon = iconMap[item.href];
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-sm border-l-2 px-2.5 py-2 text-[13px] font-medium transition-colors",
                    isActive
                      ? "border-forest bg-sage/80 text-forest"
                      : "border-transparent text-ink-secondary hover:bg-background hover:text-ink"
                  )}
                >
                  {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" /> : null}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-5 py-4">
        <Link
          href={`/${activePharmacySlug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-forest hover:underline"
        >
          <span>View Public Storefront</span>
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-ink lg:grid lg:grid-cols-[252px_1fr]">
      {/* Desktop Sidebar */}
      <aside className="hidden border-r border-line bg-surface lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="fixed inset-0 bg-ink/30"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-68 max-w-[82vw] border-r border-line bg-surface shadow-lg">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-line bg-surface px-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-sm border border-line p-1.5 text-ink-secondary hover:bg-background lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <PharmacySelector
              options={pharmacyOptions}
              activePharmacyId={activePharmacyId}
            />
          </div>

          <AccountMenu
            displayName={userDisplayName}
            email={userEmail}
            role={userRole}
          />
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 lg:px-8 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
