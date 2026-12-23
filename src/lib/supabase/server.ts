import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicEnv } from "@/lib/env";

/**
 * Creates a request-scoped Supabase server client for Server Components,
 * Server Actions, and Route Handlers.
 * Returns null if environment variables are not configured yet.
 */
export async function createSupabaseServerClient() {
  const env = getPublicEnv();
  if (!env) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Calling setAll from a Server Component can throw safely;
            // session refresh is handled in middleware.ts.
          }
        },
      },
    }
  );
}
