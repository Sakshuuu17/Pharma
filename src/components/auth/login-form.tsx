"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInAction, type AuthActionState } from "@/lib/auth/actions";

const initialState: AuthActionState = { status: "idle" };

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState
  );

  const errorMessage =
    state.status === "error" ? state.message : initialError;

  return (
    <form action={formAction} className="space-y-4">
      {errorMessage ? <Alert tone="danger">{errorMessage}</Alert> : null}

      <div className="space-y-1.5">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="admin@yourpharmacy.in"
          required
          disabled={isPending}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/admin/reset-password"
            className="text-xs font-medium text-forest hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
          disabled={isPending}
        />
      </div>

      <div className="pt-1">
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            "Sign in to Admin Console"
          )}
        </Button>
      </div>

      <p className="border-t border-line pt-4 text-[11px] leading-relaxed text-ink-secondary">
        Public registration is disabled. Accounts must be provisioned by an authorized pharmacy owner or platform operator.
      </p>
    </form>
  );
}
