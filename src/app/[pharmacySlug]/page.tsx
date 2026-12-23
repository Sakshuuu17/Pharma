import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Clock,
  FileText,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { MedicineDiscovery } from "@/components/storefront/medicine-discovery";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  buildWhatsAppInquiryUrl,
  sanitizeSnapshotItems,
  type PublicSnapshotMedicine,
} from "@/lib/storefront/helpers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDateIN } from "@/lib/utils";
import { pharmacySlugSchema } from "@/lib/validation/schemas";

interface PublicPharmacyPageProps {
  params: Promise<{ pharmacySlug: string }>;
}

interface PublicProfileRow {
  id: string;
  slug: string;
  name: string;
  legal_name: string | null;
  tagline: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  district: string | null;
  state: string;
  postal_code: string | null;
  opening_hours: Record<string, string> | null;
  drug_licence_number: string | null;
  licence_type: string | null;
  licence_issuing_authority: string | null;
  licence_verification_status: string | null;
}

export default async function PublicPharmacyPage({
  params,
}: PublicPharmacyPageProps) {
  const { pharmacySlug } = await params;

  const parsedSlug = pharmacySlugSchema.safeParse(pharmacySlug);
  if (!parsedSlug.success) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  let profile: PublicProfileRow | null = null;
  let publicPharmacists: {
    id: string;
    full_name: string;
    registration_number: string;
    qualification: string | null;
    state_council: string;
    role_title: string | null;
    duty_hours: string | null;
    is_primary: boolean;
    photo_url: string | null;
  }[] = [];
  let publishedStock: {
    id: string;
    title: string;
    summary: string | null;
    effective_from: string | null;
    published_at: string | null;
    item_count: number;
    items: PublicSnapshotMedicine[];
  } | null = null;

  if (supabase) {
    const { data } = await supabase
      .from("public_pharmacy_profiles")
      .select(
        `id, slug, name, legal_name, tagline, description, phone, email,
         address_line1, address_line2, city, district, state, postal_code,
         opening_hours, drug_licence_number, licence_type,
         licence_issuing_authority, licence_verification_status`
      )
      .eq("slug", parsedSlug.data)
      .maybeSingle();

    if (data) {
      profile = data as PublicProfileRow;

      const [{ data: phRows }, { data: stockRow }] = await Promise.all([
        supabase
          .from("public_pharmacists")
          .select(
            `id, full_name, registration_number, qualification, state_council,
             role_title, duty_hours, is_primary, photo_storage_path`
          )
          .eq("pharmacy_id", profile.id)
          .order("is_primary", { ascending: false })
          .order("full_name", { ascending: true }),
        supabase
          .from("public_stock_publications")
          .select(
            "id, title, summary, effective_from, published_at, item_count, snapshot_data"
          )
          .eq("pharmacy_id", profile.id)
          .order("published_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      publicPharmacists = (phRows ?? []).map((ph) => ({
        id: ph.id as string,
        full_name: ph.full_name as string,
        registration_number: ph.registration_number as string,
        qualification: (ph.qualification as string | null) ?? null,
        state_council: ph.state_council as string,
        role_title: (ph.role_title as string | null) ?? null,
        duty_hours: (ph.duty_hours as string | null) ?? null,
        is_primary: Boolean(ph.is_primary),
        photo_url: ph.photo_storage_path
          ? supabase.storage
              .from("public-branding")
              .getPublicUrl(ph.photo_storage_path as string).data.publicUrl
          : null,
      }));

      if (stockRow) {
        publishedStock = {
          id: stockRow.id as string,
          title: stockRow.title as string,
          summary: (stockRow.summary as string | null) ?? null,
          effective_from: (stockRow.effective_from as string | null) ?? null,
          published_at: (stockRow.published_at as string | null) ?? null,
          item_count: Number(stockRow.item_count),
          items: sanitizeSnapshotItems(stockRow.snapshot_data),
        };
      }
    } else if (parsedSlug.data !== "sample-pharmacy") {
      notFound();
    }
  }

  const isLiveRecord = profile !== null;
  const pharmacyName =
    profile?.name ?? `Preview Storefront (${parsedSlug.data})`;
  const stateLabel = profile?.state ?? "Uttar Pradesh";
  const cityLabel = profile?.city ?? null;
  const tagline =
    profile?.tagline ??
    (isLiveRecord
      ? "Registered retail pharmacy"
      : "Public pharmacy disclosure template — connect a published pharmacy to display live records.");

  const addressParts = profile
    ? [
        profile.address_line1,
        profile.address_line2,
        [profile.city, profile.district]
          .filter(Boolean)
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .join(", "),
        [profile.state, profile.postal_code].filter(Boolean).join(" — "),
      ].filter((part): part is string => Boolean(part && part.trim().length > 0))
    : [];

  const openingEntries =
    profile?.opening_hours && typeof profile.opening_hours === "object"
      ? Object.entries(profile.opening_hours).filter(
          ([k, v]) => k.trim().length > 0 && typeof v === "string" && v.trim().length > 0
        )
      : [];

  const whatsappUrl = buildWhatsAppInquiryUrl(profile?.phone, pharmacyName);

  return (
    <div className="min-h-screen bg-background text-ink">
      {/* Public Storefront Header */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-line bg-sage text-forest">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-ink">
                {pharmacyName}
              </p>
              <p className="truncate text-xs text-ink-secondary">
                {cityLabel ? `${cityLabel}, ${stateLabel}` : stateLabel}
              </p>
            </div>
          </div>

          <StatusBadge tone={isLiveRecord ? "published" : "pending"}>
            {isLiveRecord ? "Published" : "Template Preview"}
          </StatusBadge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 lg:px-8 lg:py-10">
        {!isLiveRecord ? (
          <div className="flex items-start gap-3 rounded-md border border-status-pending-border bg-status-pending-bg px-4 py-3 text-xs text-status-pending-text">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium">
                Preview Template — No published pharmacy record loaded
              </p>
              <p>
                No published pharmacy matched{" "}
                <code className="rounded-sm bg-surface px-1 py-0.5 text-[11px]">
                  /{parsedSlug.data}
                </code>
                . Unpublished or inactive pharmacies are never exposed publicly.
              </p>
            </div>
          </div>
        ) : null}

        {/* Pharmacy Identity Summary */}
        <section className="rounded-md border border-line border-t-2 border-t-forest bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
                Pharmacy Information Disclosure
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {pharmacyName}
              </h1>
              {profile?.legal_name ? (
                <p className="text-xs font-medium text-ink-secondary">
                  Legal entity: {profile.legal_name}
                </p>
              ) : null}
              <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
                {tagline}
              </p>
              {profile?.description ? (
                <p className="max-w-3xl pt-1 text-sm leading-relaxed text-ink">
                  {profile.description}
                </p>
              ) : null}
            </div>

            {whatsappUrl ? (
              <div className="shrink-0 space-y-1 sm:text-right">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-sm border border-forest bg-forest px-4 text-xs font-medium text-white transition-colors hover:bg-forest-hover"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>WhatsApp Inquiry</span>
                </a>
                <p className="text-[10px] text-ink-secondary">
                  General inquiries only · Not for prescription orders
                </p>
              </div>
            ) : null}
          </div>

          <div className="mt-6 grid gap-4 border-t border-line pt-5 text-xs text-ink-secondary sm:grid-cols-3">
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
              <div className="space-y-0.5">
                <p className="font-medium text-ink">Address</p>
                {addressParts.length > 0 ? (
                  addressParts.map((line) => <p key={line}>{line}</p>)
                ) : (
                  <p>Not provided</p>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
              <div className="space-y-0.5">
                <p className="font-medium text-ink">Contact Phone</p>
                <p>{profile?.phone ?? "Not provided"}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
              <div className="space-y-0.5">
                <p className="font-medium text-ink">Contact Email</p>
                <p className="break-all">{profile?.email ?? "Not provided"}</p>
              </div>
            </div>
          </div>

          {openingEntries.length > 0 ? (
            <div className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-xs text-ink-secondary">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest" />
              <div className="w-full space-y-1.5">
                <p className="font-medium text-ink">Operating Hours</p>
                <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                  {openingEntries.map(([day, hours]) => (
                    <div key={day} className="flex justify-between gap-2">
                      <dt className="capitalize">{day}</dt>
                      <dd className="font-medium text-ink">{hours}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          ) : null}
        </section>

        {/* Disclosure Sections */}
        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-forest" />
                  <span>Drug Licence Disclosure</span>
                </CardTitle>
                <StatusBadge
                  tone={
                    profile?.licence_verification_status === "verified"
                      ? "verified"
                      : "entered"
                  }
                >
                  {profile?.licence_verification_status === "verified"
                    ? "Verified"
                    : "Not Verified"}
                </StatusBadge>
              </div>
              <CardDescription>
                Licence details are displayed only when explicitly marked for publication.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-ink-secondary">
              <div className="flex justify-between gap-3 border-b border-line pb-2">
                <span>Licence Number</span>
                <span className="font-medium text-ink">
                  {profile?.drug_licence_number ?? "Pending publication"}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-b border-line pb-2">
                <span>Licence Type</span>
                <span className="font-medium text-ink">
                  {profile?.licence_type ?? "Not published"}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span>Issuing Authority</span>
                <span className="font-medium text-ink">
                  {profile?.licence_issuing_authority ?? "Not published"}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-forest" />
                <span>Registered Pharmacists</span>
              </CardTitle>
              <CardDescription>
                Active, publicly approved pharmacist registrations and duty hours.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {publicPharmacists.length === 0 ? (
                <p className="text-xs leading-relaxed text-ink-secondary">
                  No pharmacist entries have been published yet. Only active records explicitly approved for publication appear here.
                </p>
              ) : (
                <ul className="space-y-3">
                  {publicPharmacists.map((ph) => (
                    <li
                      key={ph.id}
                      className={`flex items-start gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0 ${
                        ph.is_primary ? "rounded-sm bg-sage/40 p-2.5 -mx-2.5" : ""
                      }`}
                    >
                      {ph.photo_url ? (
                        <img
                          src={ph.photo_url}
                          alt={ph.full_name}
                          className="h-11 w-11 shrink-0 rounded-sm border border-line object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-line bg-background text-xs font-semibold text-forest">
                          {ph.full_name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink">
                            {ph.full_name}
                          </span>
                          {ph.is_primary ? (
                            <StatusBadge tone="published">
                              Primary Pharmacist
                            </StatusBadge>
                          ) : null}
                        </div>
                        <p className="text-ink-secondary">
                          Reg: {ph.registration_number}
                          {ph.qualification ? ` · ${ph.qualification}` : ""}
                        </p>
                        <p className="text-[11px] text-ink-secondary">
                          {ph.state_council}
                          {ph.role_title ? ` · ${ph.role_title}` : ""}
                          {ph.duty_hours ? ` · ${ph.duty_hours}` : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Weekly Published Stock Discovery */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <CardTitle>
                  {publishedStock
                    ? publishedStock.title
                    : "Published Stock Updates"}
                </CardTitle>
                <CardDescription className="mt-0">
                  {publishedStock?.summary ??
                    "Informational medicine availability snapshot approved by the pharmacy administrator."}
                </CardDescription>
              </div>
              {publishedStock ? (
                <StatusBadge tone="published">Published Snapshot</StatusBadge>
              ) : null}
            </div>
            {publishedStock ? (
              <p className="pt-1 text-[11px] text-ink-secondary">
                {publishedStock.effective_from
                  ? `Effective from ${formatDateIN(publishedStock.effective_from)}`
                  : ""}
                {publishedStock.effective_from && publishedStock.published_at
                  ? " · "
                  : ""}
                {publishedStock.published_at
                  ? `Published ${formatDateIN(publishedStock.published_at)}`
                  : ""}
              </p>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            {!publishedStock ? (
              <p className="text-xs text-ink-secondary">
                No stock publications are currently available. Public visitors cannot modify inventory or disclosure records.
              </p>
            ) : (
              <MedicineDiscovery items={publishedStock.items} />
            )}

            <p className="border-t border-line pt-3 text-[11px] text-ink-secondary">
              Availability status is informational only and may change between updates. Prescription medicines cannot be ordered or dispensed online through this page.
            </p>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2 border-t border-line pt-5 text-xs text-ink-secondary sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-forest hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Powered by PharmaSite by VinayakAI</span>
          </Link>
          <span>Informational display only · Not a government certification</span>
        </div>
      </main>
    </div>
  );
}
