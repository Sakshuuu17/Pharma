"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  requestPasswordResetAction,
  type AuthActionState,
} from "@/lib/auth/actions";

const initialState: AuthActionState = { status: "idle" };

export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState(
    requestPasswordResetAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      {state.status === "error" && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      {state.status === "success" && state.message ? (
        <Alert tone="success" title="Check your inbox">
          {state.message}
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="email">Work email address</Label>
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

      <div className="pt-1">
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Sending reset link...</span>
            </>
          ) : (
            "Send reset link"
          )}
        </Button>
      </div>

      <div className="border-t border-line pt-4 text-center">
        <Link
          href="/admin"
          className="text-xs font-medium text-forest hover:underline"
        >
          Return to sign in
        </Link>
      </div>
    </form>
  );
}
