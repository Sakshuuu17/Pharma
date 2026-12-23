import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export function AuthCardShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-forest text-xs font-semibold text-white">
              P
            </span>
            <span className="flex items-baseline gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-ink">
                PharmaSite
              </span>
              <span className="hidden text-xs text-ink-secondary sm:inline">
                by VinayakAI
              </span>
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-10 lg:py-16">
        <div className="grid w-full max-w-4xl items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Calm editorial brand framing (desktop) */}
          <div className="hidden space-y-6 lg:col-span-5 lg:block">
            <div className="space-y-2.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-forest">
                Multi-Tenant Pharmacy Console
              </p>
              <h2 className="text-2xl font-semibold leading-snug tracking-tight text-ink">
                Structured operations and transparent public disclosures.
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Sign in to manage your authorized pharmacy profile, licence records, pharmacists, and published availability updates.
              </p>
            </div>

            <div className="space-y-3 border-t border-line pt-5 text-xs text-ink-secondary">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                <p>
                  Tenant-isolated access enforced with Supabase Auth and PostgreSQL Row Level Security.
                </p>
              </div>
              <p className="pl-6 text-[11px]">
                No public administrator self-registration. Access is provisioned solely through trusted ownership workflows.
              </p>
            </div>
          </div>

          {/* Focused white auth card */}
          <div className="mx-auto w-full max-w-md rounded-md border border-line bg-surface p-6 shadow-[0_1px_4px_rgba(37,44,40,0.04)] sm:p-8 lg:col-span-7">
            <div className="mb-6 space-y-1.5 border-b border-line pb-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
                Admin Access
              </p>
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                {title}
              </h1>
              <p className="text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                {description}
              </p>
            </div>
            {children}
          </div>
        </div>
      </main>

      <footer className="border-t border-line bg-surface px-5 py-4 text-center text-[11px] text-ink-secondary">
        PharmaSite by VinayakAI · Authorized pharmacy personnel only
      </footer>
    </div>
  );
}
