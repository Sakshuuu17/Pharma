import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { signOutAction } from "@/lib/auth/actions";
import { requireSuperAdminPageAccess } from "@/lib/auth/super-admin-guard";
import { formatDateIN } from "@/lib/utils";

export default async function SuperAdminConsolePage() {
  const ctx = await requireSuperAdminPageAccess();

  return (
    <div className="min-h-screen bg-background text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-forest text-xs font-semibold text-white">
              P
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">
              PharmaSite
            </span>
            <StatusBadge tone="published">Super Admin</StatusBadge>
          </div>

          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm">
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </Button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 lg:px-8">
        <SectionHeader
          eyebrow="Platform Administration"
          title="Super Admin Console"
          description="Platform-level governance entry point, strictly separated from pharmacy owner, manager, and staff roles."
          actions={<StatusBadge tone="verified">Authorized</StatusBadge>}
        />

        <div className="grid gap-5 md:grid-cols-2">
          <Card className="border-t-2 border-t-forest">
            <CardHeader>
              <div className="flex items-center gap-2 text-forest">
                <ShieldCheck className="h-4 w-4" />
                <CardTitle>Authenticated Platform Admin</CardTitle>
              </div>
              <CardDescription>
                Verified by Supabase Auth user UUID against public.platform_admins
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-secondary">Account email</span>
                <span className="font-medium text-ink">
                  {ctx.email ?? "Unavailable"}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-line pb-2">
                <span className="text-ink-secondary">Auth user UUID</span>
                <code className="text-[11px] text-ink">{ctx.userId}</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-secondary">Access granted</span>
                <span className="font-medium text-ink">
                  {formatDateIN(ctx.grantedAt)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Console Scope</CardTitle>
              <CardDescription>
                Foundation entry point ready for future governance modules
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-ink-secondary">
              <p>
                Licence verification review, pharmacy onboarding approvals, and platform-wide audit views can be added under <code className="rounded-sm bg-background px-1 py-0.5 text-[11px] text-ink">/super-admin/*</code> using <code className="rounded-sm bg-background px-1 py-0.5 text-[11px] text-ink">requireSuperAdminPageAccess()</code>.
              </p>
              <Link
                href="/admin/dashboard"
                className={buttonStyles({ variant: "outline", size: "sm" })}
              >
                Open Pharmacy Admin Console
              </Link>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
