"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  createMedicineAction,
  createMedicineBatchAction,
  setBatchActiveAction,
  setMedicineActiveAction,
  setMedicinePublishedAction,
  updateBatchQuantityAction,
  updateMedicineAction,
  type MedicineActionState,
} from "@/lib/medicines/actions";
import { formatDateIN, formatINR } from "@/lib/utils";

export interface BatchRow {
  id: string;
  medicine_id: string;
  batch_number: string;
  expiry_date: string | null;
  quantity: number;
  is_active: boolean;
}

export interface MedicineRow {
  id: string;
  name: string;
  generic_name: string | null;
  manufacturer: string | null;
  dosage_form: string | null;
  strength: string | null;
  pack_size: string | null;
  category: string | null;
  description: string | null;
  sku: string | null;
  schedule_tag: string | null;
  availability_status: string;
  quantity_note: string | null;
  reorder_threshold: number | null;
  mrp_inr: number | null;
  is_active: boolean;
  is_published: boolean;
  batches: BatchRow[];
}

const initialState: MedicineActionState = { status: "idle" };

function isExpiredDate(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const exp = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(exp.getTime())) return false;
  const now = new Date();
  const todayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  return exp.getTime() < todayUtc;
}

function MedicineForm({
  mode,
  medicine,
  onDone,
}: {
  mode: "create" | "edit";
  medicine?: MedicineRow;
  onDone: () => void;
}) {
  const router = useRouter();
  const actionFn =
    mode === "create" ? createMedicineAction : updateMedicineAction;
  const [state, formAction, isPending] = useActionState(actionFn, initialState);

  useEffect(() => {
    if (state.status === "success" && state.savedAt) {
      router.refresh();
      onDone();
    }
  }, [state.status, state.savedAt, router, onDone]);

  const err = state.fieldErrors ?? {};

  return (
    <Card className="border-t-2 border-t-forest">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle>
              {mode === "create" ? "Add Medicine" : `Edit ${medicine?.name}`}
            </CardTitle>
            <CardDescription>
              Saved strictly to private inventory. Public availability publication happens separately in Phase 3E.
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {mode === "edit" && medicine ? (
            <input type="hidden" name="id" value={medicine.id} />
          ) : null}

          {state.status === "error" && state.message ? (
            <Alert tone="danger">{state.message}</Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Brand / medicine name *</Label>
              <Input
                id="name"
                name="name"
                defaultValue={medicine?.name ?? ""}
                placeholder="e.g. Dolo 650"
                required
                disabled={isPending}
              />
              {err.name ? (
                <p className="text-xs text-status-danger-text">{err.name}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="generic_name">Generic name</Label>
              <Input
                id="generic_name"
                name="generic_name"
                defaultValue={medicine?.generic_name ?? ""}
                placeholder="e.g. Paracetamol"
                disabled={isPending}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="strength">Strength</Label>
              <Input
                id="strength"
                name="strength"
                defaultValue={medicine?.strength ?? ""}
                placeholder="e.g. 650 mg"
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dosage_form">Dosage form</Label>
              <Input
                id="dosage_form"
                name="dosage_form"
                defaultValue={medicine?.dosage_form ?? ""}
                placeholder="e.g. Tablet, Syrup"
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pack_size">Pack size</Label>
              <Input
                id="pack_size"
                name="pack_size"
                defaultValue={medicine?.pack_size ?? ""}
                placeholder="e.g. Strip of 15"
                disabled={isPending}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="manufacturer">Manufacturer</Label>
              <Input
                id="manufacturer"
                name="manufacturer"
                defaultValue={medicine?.manufacturer ?? ""}
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Input
                id="category"
                name="category"
                defaultValue={medicine?.category ?? ""}
                placeholder="e.g. Analgesic"
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sku">SKU / internal code</Label>
              <Input
                id="sku"
                name="sku"
                defaultValue={medicine?.sku ?? ""}
                disabled={isPending}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="availability_status">Availability flag</Label>
              <select
                id="availability_status"
                name="availability_status"
                defaultValue={medicine?.availability_status ?? "in_stock"}
                disabled={isPending}
                className="flex h-10 w-full rounded-sm border border-line bg-surface px-3 text-sm text-ink focus:border-forest focus:outline-none"
              >
                <option value="in_stock">In stock</option>
                <option value="limited_stock">Limited stock</option>
                <option value="out_of_stock">Out of stock</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mrp_inr">MRP (INR)</Label>
              <Input
                id="mrp_inr"
                name="mrp_inr"
                type="number"
                step="0.01"
                min="0"
                defaultValue={medicine?.mrp_inr ?? ""}
                disabled={isPending}
              />
              {err.mrp_inr ? (
                <p className="text-xs text-status-danger-text">{err.mrp_inr}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reorder_threshold">Reorder threshold</Label>
              <Input
                id="reorder_threshold"
                name="reorder_threshold"
                type="number"
                step="1"
                min="0"
                defaultValue={medicine?.reorder_threshold ?? ""}
                disabled={isPending}
              />
              {err.reorder_threshold ? (
                <p className="text-xs text-status-danger-text">
                  {err.reorder_threshold}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Notes / description</Label>
            <textarea
              id="description"
              name="description"
              rows={2}
              defaultValue={medicine?.description ?? ""}
              disabled={isPending}
              className="flex w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="outline" onClick={onDone} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : mode === "create" ? (
                "Add Medicine"
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function BatchManager({
  medicine,
  canManage,
}: {
  medicine: MedicineRow;
  canManage: boolean;
}) {
  const router = useRouter();
  const [state, formAction, isAdding] = useActionState(
    createMedicineBatchAction,
    initialState
  );
  const [isPending, startTransition] = useTransition();
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [batchError, setBatchError] = useState<string | null>(null);

  useEffect(() => {
    if (state.status === "success" && state.savedAt) {
      router.refresh();
    }
  }, [state.status, state.savedAt, router]);

  function handleQtySave(batchId: string, currentQty: number) {
    const raw = qtyDrafts[batchId];
    const parsed = raw !== undefined ? Number(raw) : currentQty;
    if (!Number.isInteger(parsed) || parsed < 0) {
      setBatchError("Quantity must be a non-negative whole number.");
      return;
    }
    setBatchError(null);
    startTransition(async () => {
      const res = await updateBatchQuantityAction(batchId, parsed);
      if (!res.ok) {
        setBatchError(res.error ?? "Unable to update batch quantity.");
        return;
      }
      router.refresh();
    });
  }

  function handleToggleBatch(batchId: string, nextActive: boolean) {
    setBatchError(null);
    startTransition(async () => {
      const res = await setBatchActiveAction(batchId, nextActive);
      if (!res.ok) {
        setBatchError(res.error ?? "Unable to update batch status.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
        Batches &amp; Expiry ({medicine.batches.length})
      </p>

      {batchError ? <Alert tone="danger">{batchError}</Alert> : null}
      {state.status === "error" && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      {medicine.batches.length > 0 ? (
        <div className="overflow-x-auto rounded-sm border border-line">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-background text-ink-secondary">
              <tr>
                <th className="px-3 py-2 font-medium">Batch</th>
                <th className="px-3 py-2 font-medium">Expiry</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Quantity</th>
                <th className="px-3 py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {medicine.batches.map((b) => {
                const expired = isExpiredDate(b.expiry_date);
                return (
                  <tr key={b.id} className={!b.is_active ? "opacity-60" : undefined}>
                    <td className="px-3 py-2 font-medium text-ink">
                      {b.batch_number}
                    </td>
                    <td className="px-3 py-2 text-ink-secondary">
                      {b.expiry_date ? formatDateIN(b.expiry_date) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {!b.is_active ? (
                        <StatusBadge tone="neutral">Inactive</StatusBadge>
                      ) : expired ? (
                        <StatusBadge tone="danger">Expired</StatusBadge>
                      ) : (
                        <StatusBadge tone="verified">Active</StatusBadge>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={isPending || !b.is_active}
                          value={qtyDrafts[b.id] ?? String(b.quantity)}
                          onChange={(e) =>
                            setQtyDrafts((prev) => ({
                              ...prev,
                              [b.id]: e.target.value,
                            }))
                          }
                          className="h-7 w-20 rounded-sm border border-line bg-surface px-2 text-xs text-ink"
                        />
                        {b.is_active ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => handleQtySave(b.id, b.quantity)}
                          >
                            Save
                          </Button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canManage ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => handleToggleBatch(b.id, !b.is_active)}
                        >
                          {b.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-ink-secondary">
          No batches recorded yet. Add a batch to track quantity and expiry accurately.
        </p>
      )}

      {medicine.is_active ? (
        <form
          action={formAction}
          className="flex flex-wrap items-end gap-2 rounded-sm border border-line bg-background p-3"
        >
          <input type="hidden" name="medicine_id" value={medicine.id} />
          <div className="space-y-1">
            <Label htmlFor={`batch-${medicine.id}`}>Batch number</Label>
            <Input
              id={`batch-${medicine.id}`}
              name="batch_number"
              placeholder="e.g. B-2026-01"
              required
              className="h-8 w-36 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`exp-${medicine.id}`}>Expiry date</Label>
            <Input
              id={`exp-${medicine.id}`}
              name="expiry_date"
              type="date"
              className="h-8 w-40 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`qty-${medicine.id}`}>Quantity</Label>
            <Input
              id={`qty-${medicine.id}`}
              name="quantity"
              type="number"
              min="0"
              step="1"
              defaultValue="0"
              required
              className="h-8 w-24 text-xs"
            />
          </div>
          <Button type="submit" size="sm" disabled={isAdding}>
            {isAdding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>Add Batch</span>
          </Button>
        </form>
      ) : null}
    </div>
  );
}

export function MedicinesClient({
  medicines,
  canManage,
  role,
}: {
  medicines: MedicineRow[];
  canManage: boolean;
  role: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<MedicineRow | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const m of medicines) {
      if (m.category) set.add(m.category);
    }
    return Array.from(set).sort();
  }, [medicines]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return medicines.filter((m) => {
      if (statusFilter === "active" && !m.is_active) return false;
      if (statusFilter === "inactive" && m.is_active) return false;
      if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.generic_name?.toLowerCase().includes(q) ?? false) ||
        (m.sku?.toLowerCase().includes(q) ?? false) ||
        (m.manufacturer?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [medicines, query, statusFilter, categoryFilter]);

  function getAvailableQty(m: MedicineRow): number {
    if (!m.is_active) return 0;
    return m.batches
      .filter((b) => b.is_active && !isExpiredDate(b.expiry_date))
      .reduce((sum, b) => sum + b.quantity, 0);
  }

  function handleToggleActive(id: string, nextActive: boolean) {
    setActionError(null);
    startTransition(async () => {
      const res = await setMedicineActiveAction(id, nextActive);
      if (!res.ok) {
        setActionError(res.error ?? "Unable to update medicine status.");
        return;
      }
      router.refresh();
    });
  }

  function handleTogglePublished(id: string, nextPublished: boolean) {
    setActionError(null);
    startTransition(async () => {
      const res = await setMedicinePublishedAction(id, nextPublished);
      if (!res.ok) {
        setActionError(res.error ?? "Unable to update publication eligibility.");
        return;
      }
      router.refresh();
    });
  }

  const activeCount = medicines.filter((m) => m.is_active).length;
  const lowStockCount = medicines.filter(
    (m) =>
      m.is_active &&
      m.reorder_threshold !== null &&
      getAvailableQty(m) <= m.reorder_threshold
  ).length;

  return (
    <div className="space-y-6">
      {!canManage ? (
        <Alert tone="info" title={`Limited editing (${role} role)`}>
          Staff accounts can manage batch quantities but cannot create, edit, deactivate, or publish medicines.
        </Alert>
      ) : null}

      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}

      {/* Compact Overview Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-secondary">Active Medicines</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
              {activeCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-secondary">Total Records</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
              {medicines.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-secondary">At / Below Reorder</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
              {lowStockCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Search, Filters & Add Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-secondary" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, generic, SKU..."
              className="h-9 w-56 pl-8 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "inactive")
            }
            className="h-9 rounded-sm border border-line bg-surface px-2.5 text-xs text-ink"
          >
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
            <option value="all">All statuses</option>
          </select>

          {categories.length > 0 ? (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-sm border border-line bg-surface px-2.5 text-xs text-ink"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {canManage && !showCreate && !editing ? (
          <Button type="button" size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>Add Medicine</span>
          </Button>
        ) : null}
      </div>

      {showCreate ? (
        <MedicineForm mode="create" onDone={() => setShowCreate(false)} />
      ) : null}
      {editing ? (
        <MedicineForm
          mode="edit"
          medicine={editing}
          onDone={() => setEditing(null)}
        />
      ) : null}

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm font-medium text-ink">No matching medicines</p>
            <p className="mt-1 text-xs text-ink-secondary">
              Adjust your search/filters or add a medicine to your private inventory.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const availQty = getAvailableQty(m);
            const isExpanded = expandedId === m.id;
            const lowStock =
              m.is_active &&
              m.reorder_threshold !== null &&
              availQty <= m.reorder_threshold;

            return (
              <Card key={m.id} className={!m.is_active ? "opacity-75" : undefined}>
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink">
                          {m.name}
                          {m.strength ? ` ${m.strength}` : ""}
                        </h3>
                        {!m.is_active ? (
                          <StatusBadge tone="danger">Inactive</StatusBadge>
                        ) : lowStock ? (
                          <StatusBadge tone="pending">Low Stock</StatusBadge>
                        ) : null}
                        <StatusBadge
                          tone={m.is_published ? "published" : "entered"}
                        >
                          {m.is_published ? "Snapshot Eligible" : "Private"}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        {[m.generic_name, m.dosage_form, m.pack_size, m.manufacturer]
                          .filter(Boolean)
                          .join(" · ") || "No extra details"}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Available (non-expired active batches):{" "}
                        <span className="font-semibold tabular-nums text-ink">
                          {availQty}
                        </span>
                        {m.mrp_inr !== null ? ` · MRP ${formatINR(m.mrp_inr)}` : ""}
                        {m.sku ? ` · SKU ${m.sku}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : m.id)
                        }
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>Batches ({m.batches.length})</span>
                      </Button>

                      {canManage ? (
                        <>
                          {m.is_active ? (
                            <Button
                              type="button"
                              variant={m.is_published ? "secondary" : "outline"}
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                handleTogglePublished(m.id, !m.is_published)
                              }
                            >
                              {m.is_published ? "Unapprove" : "Approve for Snapshot"}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            onClick={() => {
                              setShowCreate(false);
                              setEditing(m);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleToggleActive(m.id, !m.is_active)}
                          >
                            {m.is_active ? "Deactivate" : "Reactivate"}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {isExpanded ? (
                    <BatchManager medicine={m} canManage={canManage} />
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
