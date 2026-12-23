import Link from "next/link";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { UpdatePasswordForm } from "@/components/auth/update-password-form";
import { buttonStyles } from "@/components/ui/button";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function UpdatePasswordPage() {
  const supabase = await createSupabaseServerClient();
  const userResult = supabase ? await supabase.auth.getUser() : null;
  const user = userResult?.data.user ?? null;

  return (
    <AuthCardShell
      title="Set a new password"
      description="Choose a strong password of at least 8 characters for your administrator account."
    >
      {user ? (
        <UpdatePasswordForm />
      ) : (
        <div className="space-y-4 text-xs text-ink-secondary">
          <div className="rounded-sm border border-status-pending-border bg-status-pending-bg px-3 py-2.5 text-status-pending-text">
            No active recovery session was found. Open the password reset link from your email or request a new link below.
          </div>
          <Link
            href="/admin/reset-password"
            className={buttonStyles({ variant: "primary", className: "w-full" })}
          >
            Request reset link
          </Link>
        </div>
      )}
    </AuthCardShell>
  );
}
