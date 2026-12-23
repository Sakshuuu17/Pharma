import { redirect } from "next/navigation";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { LoginForm } from "@/components/auth/login-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      redirect("/admin/dashboard");
    }
  }

  const params = await searchParams;
  const initialError =
    params.error === "invalid_or_expired_link"
      ? "The authentication link is invalid or has expired. Please request a new one."
      : undefined;

  return (
    <AuthCardShell
      title="Sign in"
      description="Access your pharmacy's private profile, disclosures, and compliance workspace."
    >
      <LoginForm initialError={initialError} />
    </AuthCardShell>
  );
}
