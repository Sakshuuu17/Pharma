import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";

const PUBLIC_ADMIN_PATHS = new Set([
  "/admin",
  "/admin/reset-password",
  "/admin/update-password",
]);

function isAnyAdminPath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/super-admin" ||
    pathname.startsWith("/super-admin/")
  );
}

function isProtectedAdminPath(pathname: string): boolean {
  return (
    (pathname.startsWith("/admin/") && !PUBLIC_ADMIN_PATHS.has(pathname)) ||
    pathname === "/super-admin" ||
    pathname.startsWith("/super-admin/")
  );
}

/**
 * Refreshes the Supabase session cookie on incoming requests and enforces
 * baseline authentication gating on protected `/admin/*` routes.
 *
 * Security notes:
 * - In production, missing Supabase environment variables fail closed (503)
 *   for admin routes rather than allowing unauthenticated access.
 * - Middleware is a coarse UX gate only; every protected Server Component,
 *   Server Action, and Route Handler MUST independently call
 *   `getAuthorizedAdminContext()` / `requireAdminPageAccess()`.
 */
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const env = getPublicEnv();

  if (!env) {
    if (process.env.NODE_ENV === "production" && isAnyAdminPath(pathname)) {
      return new NextResponse("Admin authentication is not configured.", {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Use getUser() rather than getSession() so the token is verified server-side.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtectedAdminPath(pathname) && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  if (pathname === "/admin" && user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/dashboard";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}
