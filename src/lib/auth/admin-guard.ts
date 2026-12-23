import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PharmacyAdminRole, VerificationStatus } from "@/types/database";

export const ACTIVE_PHARMACY_COOKIE = "pharmasite_active_pharmacy";

export interface AuthorizedPharmacySummary {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  phone: string | null;
  email: string | null;
  address_line1: string | null;
  city: string | null;
  state: string;
  drug_licence_number: string | null;
  licence_verification_status: VerificationStatus;
  licence_is_published: boolean;
  is_published: boolean;
}

export interface AuthorizedMembership {
  id: string;
  pharmacy_id: string;
  role: PharmacyAdminRole;
  display_name: string | null;
  pharmacy: AuthorizedPharmacySummary;
}

export interface AdminAuthContext {
  userId: string;
  email: string | null;
  memberships: AuthorizedMembership[];
  activeMembership: AuthorizedMembership;
}

export class AdminAuthorizationError extends Error {
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "MISCONFIGURED";

  constructor(
    code: "UNAUTHENTICATED" | "FORBIDDEN" | "MISCONFIGURED",
    message: string
  ) {
    super(message);
    this.name = "AdminAuthorizationError";
    this.code = code;
  }
}

/**
 * Verifies BOTH authentication (`auth.getUser()`) AND active membership in
 * `public.pharmacy_admins` for an active pharmacy (`pharmacies.is_active = true`).
 *
 * Security rules:
 * - Authentication alone never grants access to admin resources.
 * - Active pharmacy cookie is validated against real DB memberships;
 *   forged or stale cookie values are never trusted.
 * - Fails closed if Supabase environment variables are missing.
 */
export async function getAuthorizedAdminContext(options?: {
  pharmacyId?: string;
  allowedRoles?: PharmacyAdminRole[];
}): Promise<AdminAuthContext> {
  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    throw new AdminAuthorizationError(
      "MISCONFIGURED",
      "Supabase server environment variables are not configured."
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AdminAuthorizationError(
      "UNAUTHENTICATED",
      "Authentication required to access pharmacy administration."
    );
  }

  const { data: rows, error: membershipError } = await supabase
    .from("pharmacy_admins")
    .select(
      `id, pharmacy_id, role, display_name,
       pharmacies!inner(
         id, slug, name, tagline, phone, email, address_line1, city, state,
         drug_licence_number, licence_verification_status, licence_is_published,
         is_published, is_active
       )`
    )
    .eq("user_id", user.id)
    .eq("is_active", true)
    .eq("pharmacies.is_active", true)
    .order("created_at", { ascending: true });

  if (membershipError) {
    throw new AdminAuthorizationError(
      "FORBIDDEN",
      "Unable to verify active pharmacy administrator membership."
    );
  }

  const memberships: AuthorizedMembership[] = (rows ?? []).flatMap((row) => {
    const rawPharmacy = Array.isArray(row.pharmacies)
      ? row.pharmacies[0]
      : row.pharmacies;

    if (!rawPharmacy) {
      return [];
    }

    return [
      {
        id: row.id as string,
        pharmacy_id: row.pharmacy_id as string,
        role: row.role as PharmacyAdminRole,
        display_name: (row.display_name as string | null) ?? null,
        pharmacy: {
          id: rawPharmacy.id as string,
          slug: rawPharmacy.slug as string,
          name: rawPharmacy.name as string,
          tagline: (rawPharmacy.tagline as string | null) ?? null,
          phone: (rawPharmacy.phone as string | null) ?? null,
          email: (rawPharmacy.email as string | null) ?? null,
          address_line1: (rawPharmacy.address_line1 as string | null) ?? null,
          city: (rawPharmacy.city as string | null) ?? null,
          state: rawPharmacy.state as string,
          drug_licence_number:
            (rawPharmacy.drug_licence_number as string | null) ?? null,
          licence_verification_status:
            rawPharmacy.licence_verification_status as VerificationStatus,
          licence_is_published: Boolean(rawPharmacy.licence_is_published),
          is_published: Boolean(rawPharmacy.is_published),
        },
      },
    ];
  });

  if (memberships.length === 0) {
    throw new AdminAuthorizationError(
      "FORBIDDEN",
      "No active pharmacy administrator membership found for this account."
    );
  }

  // Resolve requested or cookie-selected pharmacy strictly against verified memberships
  const cookieStore = await cookies();
  const cookiePharmacyId = cookieStore.get(ACTIVE_PHARMACY_COOKIE)?.value;

  let activeMembership = memberships[0]!;

  if (options?.pharmacyId) {
    const explicit = memberships.find(
      (m) => m.pharmacy_id === options.pharmacyId
    );
    if (!explicit) {
      throw new AdminAuthorizationError(
        "FORBIDDEN",
        "You are not authorized to manage this pharmacy."
      );
    }
    activeMembership = explicit;
  } else if (cookiePharmacyId) {
    const matched = memberships.find((m) => m.pharmacy_id === cookiePharmacyId);
    if (matched) {
      activeMembership = matched;
    }
  }

  if (
    options?.allowedRoles &&
    options.allowedRoles.length > 0 &&
    !options.allowedRoles.includes(activeMembership.role)
  ) {
    throw new AdminAuthorizationError(
      "FORBIDDEN",
      "Your role does not permit this operation."
    );
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    memberships,
    activeMembership,
  };
}

/**
 * Convenience guard for protected Server Component pages.
 * - Unauthenticated -> `/admin`
 * - Authenticated without active pharmacy membership -> `/admin/no-access`
 * - Role mismatch -> `/admin/dashboard`
 */
export async function requireAdminPageAccess(options?: {
  pharmacyId?: string;
  allowedRoles?: PharmacyAdminRole[];
}): Promise<AdminAuthContext> {
  try {
    return await getAuthorizedAdminContext(options);
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      if (error.code === "UNAUTHENTICATED") {
        redirect("/admin");
      }
      if (error.code === "FORBIDDEN") {
        redirect(options?.allowedRoles ? "/admin/dashboard" : "/admin/no-access");
      }
    }
    throw error;
  }
}
