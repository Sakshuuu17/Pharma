"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { selectActivePharmacyAction } from "@/lib/auth/actions";

export interface PharmacyOption {
  pharmacyId: string;
  name: string;
  city: string | null;
  role: string;
}

export function PharmacySelector({
  options,
  activePharmacyId,
}: {
  options: PharmacyOption[];
  activePharmacyId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const active = options.find((o) => o.pharmacyId === activePharmacyId) ?? options[0];

  if (!active) return null;

  if (options.length === 1) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <Building2 className="h-3.5 w-3.5 shrink-0 text-forest" />
        <span className="truncate font-medium text-ink">{active.name}</span>
        {active.city ? (
          <span className="hidden text-ink-secondary sm:inline">
            · {active.city}
          </span>
        ) : null}
      </div>
    );
  }

  function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const nextPharmacyId = event.target.value;
    setError(null);
    startTransition(async () => {
      const result = await selectActivePharmacyAction(nextPharmacyId);
      if (!result.ok) {
        setError(result.error ?? "Unable to switch pharmacy.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-2">
      <Building2 className="h-3.5 w-3.5 shrink-0 text-forest" />
      <label htmlFor="pharmacy-selector" className="sr-only">
        Active pharmacy
      </label>
      <select
        id="pharmacy-selector"
        value={activePharmacyId}
        onChange={handleChange}
        disabled={isPending}
        className="h-8 max-w-[230px] rounded-sm border border-line bg-background px-2.5 text-xs font-medium text-ink transition-colors hover:border-line-strong focus:border-forest focus:outline-none disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.pharmacyId} value={option.pharmacyId}>
            {option.name} ({option.role})
          </option>
        ))}
      </select>
      {error ? (
        <span className="text-[11px] text-status-danger-text">{error}</span>
      ) : null}
    </div>
  );
}
