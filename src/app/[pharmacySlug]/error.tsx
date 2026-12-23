"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";

export default function StorefrontError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 text-ink">
      <div className="w-full max-w-md space-y-4 rounded-md border border-line bg-surface p-7 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-sm border border-status-danger-border bg-status-danger-bg text-status-danger-text">
          <AlertCircle className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-ink">
            Unable to load pharmacy page
          </h1>
          <p className="text-xs leading-relaxed text-ink-secondary">
            We encountered a temporary issue while loading this storefront. Please try again.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Button type="button" size="sm" onClick={() => reset()}>
            Try again
          </Button>
          <Link
            href="/"
            className={buttonStyles({ variant: "outline", size: "sm" })}
          >
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
