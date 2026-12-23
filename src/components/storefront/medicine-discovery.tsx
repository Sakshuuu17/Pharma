"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import type { PublicSnapshotMedicine } from "@/lib/storefront/helpers";
import { formatINR } from "@/lib/utils";

function availabilityBadge(
  status: PublicSnapshotMedicine["availability_status"]
) {
  if (status === "in_stock") {
    return <StatusBadge tone="verified">In Stock</StatusBadge>;
  }
  if (status === "limited_stock") {
    return <StatusBadge tone="pending">Limited Stock</StatusBadge>;
  }
  return <StatusBadge tone="danger">Out of Stock</StatusBadge>;
}

export function MedicineDiscovery({
  items,
}: {
  items: PublicSnapshotMedicine[];
}) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [formFilter, setFormFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "in_stock" | "limited_stock" | "out_of_stock"
  >("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set).sort();
  }, [items]);

  const dosageForms = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.dosage_form) set.add(item.dosage_form);
    }
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (formFilter !== "all" && item.dosage_form !== formFilter) {
        return false;
      }
      if (
        availabilityFilter !== "all" &&
        item.availability_status !== availabilityFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.generic_name?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, query, categoryFilter, formFilter, availabilityFilter]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    categoryFilter !== "all" ||
    formFilter !== "all" ||
    availabilityFilter !== "all";

  function handleReset() {
    setQuery("");
    setCategoryFilter("all");
    setFormFilter("all");
    setAvailabilityFilter("all");
  }

  if (items.length === 0) {
    return (
      <p className="text-xs text-ink-secondary">
        No medicines were listed in this published snapshot.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 sm:max-w-xs">
          <label htmlFor="storefront-med-search" className="sr-only">
            Search medicines by name or generic name
          </label>
          <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-ink-secondary" />
          <Input
            id="storefront-med-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search medicine or generic name..."
            className="pl-8 text-xs"
          />
        </div>

        <label htmlFor="storefront-availability-filter" className="sr-only">
          Filter by availability
        </label>
        <select
          id="storefront-availability-filter"
          aria-label="Filter by availability"
          value={availabilityFilter}
          onChange={(e) =>
            setAvailabilityFilter(
              e.target.value as
                | "all"
                | "in_stock"
                | "limited_stock"
                | "out_of_stock"
            )
          }
          className="h-10 rounded-sm border border-line bg-surface px-3 text-xs text-ink focus:border-forest focus:outline-none"
        >
          <option value="all">All availability</option>
          <option value="in_stock">In Stock</option>
          <option value="limited_stock">Limited Stock</option>
          <option value="out_of_stock">Out of Stock</option>
        </select>

        {categories.length > 0 ? (
          <>
            <label htmlFor="storefront-category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="storefront-category-filter"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 rounded-sm border border-line bg-surface px-3 text-xs text-ink focus:border-forest focus:outline-none"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </>
        ) : null}

        {dosageForms.length > 0 ? (
          <>
            <label htmlFor="storefront-form-filter" className="sr-only">
              Filter by dosage form
            </label>
            <select
              id="storefront-form-filter"
              aria-label="Filter by dosage form"
              value={formFilter}
              onChange={(e) => setFormFilter(e.target.value)}
              className="h-10 rounded-sm border border-line bg-surface px-3 text-xs text-ink focus:border-forest focus:outline-none"
            >
              <option value="all">All forms</option>
              {dosageForms.map((form) => (
                <option key={form} value={form}>
                  {form}
                </option>
              ))}
            </select>
          </>
        ) : null}

        {hasActiveFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </Button>
        ) : null}
      </div>

      <p className="text-[11px] text-ink-secondary">
        Showing {filtered.length} of {items.length} published medicine
        {items.length === 1 ? "" : "s"}
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-sm border border-line bg-background px-4 py-8 text-center">
          <p className="text-sm font-medium text-ink">
            No matching medicines found
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Try adjusting your search or clearing the active filters.
          </p>
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={handleReset}
            >
              Reset Filters
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="divide-y divide-line rounded-sm border border-line bg-surface">
          {filtered.map((item) => {
            const isOpen = expandedId === item.medicine_id;
            return (
              <div key={item.medicine_id} className="p-3.5 sm:px-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {item.name}
                        {item.strength ? ` ${item.strength}` : ""}
                      </p>
                      {availabilityBadge(item.availability_status)}
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {[item.generic_name, item.dosage_form, item.pack_size]
                        .filter(Boolean)
                        .join(" · ") || "General listed item"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : item.medicine_id)}
                    aria-expanded={isOpen}
                    className="inline-flex items-center gap-1 self-start rounded-sm border border-line px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink sm:self-auto cursor-pointer"
                  >
                    <span>{isOpen ? "Hide details" : "Details"}</span>
                    {isOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {isOpen ? (
                  <dl className="mt-3 grid gap-3 border-t border-line pt-3 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-ink-secondary">Generic Name</dt>
                      <dd className="font-medium text-ink">
                        {item.generic_name ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Strength</dt>
                      <dd className="font-medium text-ink">
                        {item.strength ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Dosage Form</dt>
                      <dd className="font-medium text-ink">
                        {item.dosage_form ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Pack Size</dt>
                      <dd className="font-medium text-ink">
                        {item.pack_size ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Category</dt>
                      <dd className="font-medium text-ink">
                        {item.category ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Manufacturer</dt>
                      <dd className="font-medium text-ink">
                        {item.manufacturer ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">MRP</dt>
                      <dd className="font-medium text-ink">
                        {item.mrp_inr !== null ? formatINR(item.mrp_inr) : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-secondary">Availability</dt>
                      <dd className="mt-0.5">
                        {availabilityBadge(item.availability_status)}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
