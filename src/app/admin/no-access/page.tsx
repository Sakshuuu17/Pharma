import { redirect } from "next/navigation";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function NoAccessPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect("/admin");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin");
  }

  return (
    <AuthCardShell
      title="No active pharmacy access"
      description="Your account is signed in, but no active pharmacy administrator membership is assigned to it."
    >
      <div className="space-y-5">
        <Alert tone="warning" title={`Signed in as ${user.email}`}>
          Signing in alone does not grant access to any pharmacy workspace. Ask an authorized pharmacy owner or platform operator to provision your membership.
        </Alert>

        <form action={signOutAction}>
          <Button type="submit" variant="outline" className="w-full">
            Sign out
          </Button>
        </form>
      </div>
    </AuthCardShell>
  );
}
