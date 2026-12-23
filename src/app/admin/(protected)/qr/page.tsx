import QRCode from "qrcode";
import { QrSharingClient } from "@/components/qr/qr-sharing-client";
import { Alert } from "@/components/ui/alert";
import { SectionHeader } from "@/components/ui/section-header";
import { requireAdminPageAccess } from "@/lib/auth/admin-guard";
import { buildCanonicalStorefrontUrl } from "@/lib/qr/url";

const QR_OPTIONS = {
  errorCorrectionLevel: "M" as const,
  margin: 4,
  color: {
    dark: "#174B38",
    light: "#FFFFFF",
  },
};

export default async function AdminQrPage() {
  const ctx = await requireAdminPageAccess();
  const pharmacy = ctx.activeMembership.pharmacy;

  const urlResult = buildCanonicalStorefrontUrl(
    process.env.NEXT_PUBLIC_SITE_URL,
    pharmacy.slug
  );

  if (!urlResult.ok) {
    return (
      <div className="space-y-6">
        <SectionHeader
          eyebrow="Inventory & Disclosure"
          title="QR Code & Sharing"
          description="Generate printable QR codes pointing to your pharmacy's canonical public storefront."
        />
        <Alert tone="danger" title="QR Code Configuration Error">
          {urlResult.error}
        </Alert>
      </div>
    );
  }

  let svgMarkup: string;
  let pngDataUrl: string;

  try {
    [svgMarkup, pngDataUrl] = await Promise.all([
      QRCode.toString(urlResult.url, {
        ...QR_OPTIONS,
        type: "svg",
      }),
      QRCode.toDataURL(urlResult.url, {
        ...QR_OPTIONS,
        type: "image/png",
        width: 1024,
      }),
    ]);
  } catch {
    return (
      <div className="space-y-6">
        <SectionHeader
          eyebrow="Inventory & Disclosure"
          title="QR Code & Sharing"
          description="Generate printable QR codes pointing to your pharmacy's canonical public storefront."
        />
        <Alert tone="danger" title="Unable to generate QR code">
          An error occurred while generating the QR assets locally. Please try again.
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="print-hidden">
        <SectionHeader
          eyebrow="Inventory & Disclosure"
          title="QR Code & Sharing"
          description="Preview, download, share, or print the canonical QR placard for your active pharmacy storefront."
        />
      </div>

      <QrSharingClient
        pharmacyName={pharmacy.name}
        pharmacySlug={pharmacy.slug}
        canonicalUrl={urlResult.url}
        isPublished={pharmacy.is_published}
        svgMarkup={svgMarkup}
        pngDataUrl={pngDataUrl}
      />
    </div>
  );
}
