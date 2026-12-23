"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ACTIVE_PHARMACY_COOKIE,
  getAuthorizedAdminContext,
} from "@/lib/auth/admin-guard";
import { getPublicEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(160),
  password: z.string().min(1, "Password is required.").max(200),
});

const resetRequestSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(160),
});

const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long.")
      .max(200),
    confirmPassword: z.string().min(1, "Please confirm your password.").max(200),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const selectPharmacySchema = z.object({
  pharmacyId: z.string().uuid("Invalid pharmacy identifier."),
});

export async function signInAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your sign-in details.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "Authentication service is not configured.",
    };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    // Intentionally generic error to avoid account enumeration.
    return {
      status: "error",
      message: "Invalid email or password.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_PHARMACY_COOKIE);

  redirect("/admin/dashboard");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }

  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_PHARMACY_COOKIE);

  redirect("/admin");
}

export async function requestPasswordResetAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = resetRequestSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const env = getPublicEnv();
  if (!supabase || !env) {
    return {
      status: "error",
      message: "Authentication service is not configured.",
    };
  }

  const redirectTo = `${env.NEXT_PUBLIC_SITE_URL}/auth/callback?next=/admin/update-password`;

  // Always return the same neutral message whether or not the email exists.
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });

  return {
    status: "success",
    message:
      "If an authorized account exists for that email address, a password reset link has been sent.",
  };
}

export async function updatePasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = updatePasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your password entries.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "Authentication service is not configured.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      status: "error",
      message:
        "Your password reset session has expired. Please request a new reset link.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: "Unable to update password. Please try again with a stronger password.",
    };
  }

  return {
    status: "success",
    message: "Your password has been updated. You can now return to the admin console.",
  };
}

export async function selectActivePharmacyAction(
  pharmacyId: string
): Promise<{ ok: boolean; error?: string }> {
  const parsed = selectPharmacySchema.safeParse({ pharmacyId });
  if (!parsed.success) {
    return { ok: false, error: "Invalid pharmacy identifier." };
  }

  try {
    // Reject switching to any pharmacy the user does NOT actively belong to.
    await getAuthorizedAdminContext({ pharmacyId: parsed.data.pharmacyId });
  } catch {
    return { ok: false, error: "Unauthorized pharmacy selection." };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_PHARMACY_COOKIE, parsed.data.pharmacyId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: 60 * 60 * 24 * 7,
  });

  revalidatePath("/admin", "layout");
  return { ok: true };
}
