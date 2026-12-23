import Link from "next/link";
import { Building2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";

export default function StorefrontNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 text-ink">
      <div className="w-full max-w-md space-y-4 rounded-md border border-line bg-surface p-7 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-sm border border-line bg-background text-forest">
          <Building2 className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
            404 · Not Available
          </p>
          <h1 className="text-lg font-semibold text-ink">
            Pharmacy storefront not found
          </h1>
          <p className="text-xs leading-relaxed text-ink-secondary">
            This pharmacy does not exist, has not been published publicly, or is currently inactive.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href="/"
            className={buttonStyles({ variant: "primary", size: "sm" })}
          >
            Return to PharmaSite
          </Link>
        </div>
      </div>
    </div>
  );
}
