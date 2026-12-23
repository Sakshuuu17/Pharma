"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Send,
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
  createStockPublicationAction,
  setStockPublicationStatusAction,
  type StockPublicationActionState,
} from "@/lib/stock-publications/actions";
import { formatDateIN, formatINR } from "@/lib/utils";

export interface SnapshotItem {
  medicine_id: string;
  name: string;
  generic_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  pack_size: string | null;
  category: string | null;
  manufacturer: string | null;
  mrp_inr: number | null;
  availability_status: "in_stock" | "limited_stock" | "out_of_stock";
}

export interface PublicationRow {
  id: string;
  title: string;
  summary: string | null;
  status: "draft" | "published" | "archived";
  item_count: number;
  snapshot_data: SnapshotItem[];
  published_at: string | null;
  created_at: string;
}

const initialState: StockPublicationActionState = { status: "idle" };

function availabilityBadge(status: SnapshotItem["availability_status"]) {
  if (status === "in_stock") {
    return <StatusBadge tone="verified">In Stock</StatusBadge>;
  }
  if (status === "limited_stock") {
    return <StatusBadge tone="pending">Limited</StatusBadge>;
  }
  return <StatusBadge tone="danger">Out of Stock</StatusBadge>;
}

export function StockUpdatesClient({
  publications,
  eligibleCount,
  canManage,
  role,
}: {
  publications: PublicationRow[];
  eligibleCount: number;
  canManage: boolean;
  role: string;
}) {
  const router = useRouter();
  const [state, formAction, isCreating] = useActionState(
    createStockPublicationAction,
    initialState
  );
  const [expandedId, setExpandedId] = useState<string | null>(
    publications.find((p) => p.status === "published")?.id ?? null
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (state.status === "success" && state.savedAt) {
      router.refresh();
    }
  }, [state.status, state.savedAt, router]);

  function handleStatus(id: string, status: "published" | "archived") {
    setActionError(null);
    startTransition(async () => {
      const res = await setStockPublicationStatusAction(id, status);
      if (!res.ok) {
        setActionError(res.error ?? "Unable to update publication status.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {!canManage ? (
        <Alert tone="info" title={`Read-only view (${role} role)`}>
          Staff accounts can inspect stock publication status, but only <strong>owner</strong> and <strong>manager</strong> accounts may create, publish, or unpublish snapshots.
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert tone="success">{state.message}</Alert>
      ) : null}
      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}

      {canManage ? (
        <Card className="border-t-2 border-t-forest">
          <CardHeader>
            <CardTitle>Create Weekly Stock Snapshot</CardTitle>
            <CardDescription>
              Snapshots include only <strong>{eligibleCount}</strong> active medicine{eligibleCount === 1 ? "" : "s"} approved for publication. Availability is calculated server-side from active, non-expired batches—never exposing exact quantities, batch IDs, or reorder thresholds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={formAction} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="title">Publication title *</Label>
                  <Input
                    id="title"
                    name="title"
                    placeholder="e.g. Weekly Stock Update — 23 Dec 2026"
                    required
                    disabled={isCreating}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="summary">Short public note</Label>
                  <Input
                    id="summary"
                    name="summary"
                    placeholder="Optional note shown above the public list"
                    disabled={isCreating}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-[11px] text-ink-secondary">
                  Publishing archives any previously published snapshot automatically.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    name="intent"
                    value="draft"
                    variant="outline"
                    size="sm"
                    disabled={isCreating}
                  >
                    {isCreating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    <span>Save Draft</span>
                  </Button>
                  <Button
                    type="submit"
                    name="intent"
                    value="publish"
                    size="sm"
                    disabled={isCreating}
                  >
                    {isCreating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Generate &amp; Publish</span>
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Publications History */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">
            Publication History ({publications.length})
          </h2>
          {!canManage ? (
            <StatusBadge tone="neutral">
              <Lock className="mr-1 h-3 w-3" />
              Read-Only
            </StatusBadge>
          ) : null}
        </div>

        {publications.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center">
              <p className="text-sm font-medium text-ink">
                No stock publications yet
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Approve medicines in Inventory, then create a weekly stock snapshot above.
              </p>
            </CardContent>
          </Card>
        ) : (
          publications.map((pub) => {
            const isExpanded = expandedId === pub.id;
            const tone =
              pub.status === "published"
                ? "published"
                : pub.status === "archived"
                  ? "neutral"
                  : "pending";

            return (
              <Card key={pub.id}>
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink">
                          {pub.title}
                        </h3>
                        <StatusBadge tone={tone}>{pub.status}</StatusBadge>
                      </div>
                      {pub.summary ? (
                        <p className="text-xs text-ink-secondary">
                          {pub.summary}
                        </p>
                      ) : null}
                      <p className="text-[11px] text-ink-secondary">
                        {pub.item_count} item{pub.item_count === 1 ? "" : "s"} ·{" "}
                        {pub.published_at
                          ? `Published ${formatDateIN(pub.published_at)}`
                          : `Created ${formatDateIN(pub.created_at)}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : pub.id)
                        }
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>Preview</span>
                      </Button>

                      {canManage && pub.status === "draft" ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleStatus(pub.id, "published")}
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Publish</span>
                        </Button>
                      ) : null}

                      {canManage && pub.status === "published" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleStatus(pub.id, "archived")}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          <span>Unpublish</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="mt-4 border-t border-line pt-4">
                      {pub.snapshot_data.length === 0 ? (
                        <p className="text-xs text-ink-secondary">
                          This snapshot contains 0 medicines (no active approved medicines at snapshot time).
                        </p>
                      ) : (
                        <div className="overflow-x-auto rounded-sm border border-line">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-line bg-background text-ink-secondary">
                              <tr>
                                <th className="px-3 py-2 font-medium">Medicine</th>
                                <th className="px-3 py-2 font-medium">Generic</th>
                                <th className="px-3 py-2 font-medium">MRP</th>
                                <th className="px-3 py-2 font-medium">Availability</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {pub.snapshot_data.map((item) => (
                                <tr key={item.medicine_id}>
                                  <td className="px-3 py-2 font-medium text-ink">
                                    {item.name}
                                    {item.strength ? ` ${item.strength}` : ""}
                                  </td>
                                  <td className="px-3 py-2 text-ink-secondary">
                                    {item.generic_name ?? "—"}
                                  </td>
                                  <td className="px-3 py-2 text-ink-secondary">
                                    {formatINR(item.mrp_inr)}
                                  </td>
                                  <td className="px-3 py-2">
                                    {availabilityBadge(item.availability_status)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
