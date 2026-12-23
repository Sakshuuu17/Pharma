import {
  StockUpdatesClient,
  type PublicationRow,
  type SnapshotItem,
} from "@/components/stock-updates/stock-updates-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminStockUpdatesPage() {
  const ctx = await requireAdminPageAccess();
  const { activeMembership } = ctx;
  const pharmacyId = activeMembership.pharmacy_id;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new Error("Supabase server client is not configured.");
  }

  const [{ data: pubs, error: pubErr }, { count: eligibleCount }] =
    await Promise.all([
      supabase
        .from("stock_publications")
        .select(
          "id, title, summary, status, item_count, snapshot_data, published_at, created_at"
        )
        .eq("pharmacy_id", pharmacyId)
        .order("created_at", { ascending: false }),
      supabase
        .from("medicines")
        .select("id", { count: "exact", head: true })
        .eq("pharmacy_id", pharmacyId)
        .eq("is_active", true)
        .eq("is_published", true),
    ]);

  if (pubErr) {
    throw new Error("Unable to load stock publications.");
  }

  const publications: PublicationRow[] = (pubs ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    summary: (row.summary as string | null) ?? null,
    status: row.status as PublicationRow["status"],
    item_count: Number(row.item_count),
    snapshot_data: Array.isArray(row.snapshot_data)
      ? (row.snapshot_data as SnapshotItem[])
      : [],
    published_at: (row.published_at as string | null) ?? null,
    created_at: row.created_at as string,
  }));

  const canManage =
    activeMembership.role === "owner" || activeMembership.role === "manager";

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Inventory & Disclosure"
        title="Weekly Stock Updates"
        description="Generate immutable public availability snapshots from active approved medicines and non-expired batches."
      />

      <StockUpdatesClient
        publications={publications}
        eligibleCount={eligibleCount ?? 0}
        canManage={canManage}
        role={activeMembership.role}
      />
    </div>
  );
}
