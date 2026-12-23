import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface SuperAdminAuthContext {
  userId: string;
  email: string | null;
  grantedAt: string;
}

export class SuperAdminAuthorizationError extends Error {
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "MISCONFIGURED";

  constructor(
    code: "UNAUTHENTICATED" | "FORBIDDEN" | "MISCONFIGURED",
    message: string
  ) {
    super(message);
    this.name = "SuperAdminAuthorizationError";
    this.code = code;
  }
}

/**
 * Verifies BOTH server-side authentication (`auth.getUser()`) AND an active
 * platform Super Admin record in `public.platform_admins` keyed strictly by
 * Supabase Auth user UUID (never by email alone).
 *
 * Completely separate from pharmacy-level `owner`/`manager`/`staff` roles.
 * Fails closed on any missing config, session, or membership error.
 */
export async function getAuthorizedSuperAdminContext(): Promise<SuperAdminAuthContext> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    throw new SuperAdminAuthorizationError(
      "MISCONFIGURED",
      "Supabase server environment variables are not configured."
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new SuperAdminAuthorizationError(
      "UNAUTHENTICATED",
      "Authentication required to access the Super Admin Console."
    );
  }

  const { data: adminRow, error: roleError } = await supabase
    .from("platform_admins")
    .select("user_id, granted_at, is_active")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (roleError || !adminRow) {
    throw new SuperAdminAuthorizationError(
      "FORBIDDEN",
      "Super Admin privileges are required to access this resource."
    );
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    grantedAt: adminRow.granted_at as string,
  };
}

/**
 * Convenience guard for protected `/super-admin/*` Server Component pages.
 */
export async function requireSuperAdminPageAccess(): Promise<SuperAdminAuthContext> {
  try {
    return await getAuthorizedSuperAdminContext();
  } catch (error) {
    if (error instanceof SuperAdminAuthorizationError) {
      if (error.code === "UNAUTHENTICATED") {
        redirect("/admin");
      }
      if (error.code === "FORBIDDEN") {
        redirect("/admin/no-access");
      }
    }
    throw error;
  }
}
