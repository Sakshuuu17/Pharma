"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
  Share2,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonStyles } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function QrSharingClient({
  pharmacyName,
  pharmacySlug,
  canonicalUrl,
  isPublished,
  svgMarkup,
  pngDataUrl,
}: {
  pharmacyName: string;
  pharmacySlug: string;
  canonicalUrl: string;
  isPublished: boolean;
  svgMarkup: string;
  pngDataUrl: string;
}) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  function triggerDownload(href: string, filename: string) {
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function handleDownloadPng() {
    triggerDownload(pngDataUrl, `${pharmacySlug}-qr.png`);
    setFeedback({ tone: "success", message: "High-resolution PNG downloaded." });
  }

  function handleDownloadSvg() {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    triggerDownload(objectUrl, `${pharmacySlug}-qr.svg`);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setFeedback({ tone: "success", message: "Print-ready SVG downloaded." });
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      setFeedback({ tone: "success", message: "Storefront URL copied." });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({
        tone: "danger",
        message: "Unable to copy automatically. Please copy the URL manually.",
      });
    }
  }

  async function handleShare() {
    if (!canNativeShare) {
      await handleCopyUrl();
      return;
    }

    try {
      await navigator.share({
        title: pharmacyName,
        text: `View ${pharmacyName} on PharmaSite`,
        url: canonicalUrl,
      });
      setFeedback({ tone: "success", message: "Share dialog opened." });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      await handleCopyUrl();
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="space-y-6">
      {!isPublished ? (
        <div className="print-hidden">
          <Alert tone="warning" title="Storefront is not yet published">
            This QR code points to your canonical public URL, but visitors scanning it will see a 404 page until your pharmacy storefront is marked published.
          </Alert>
        </div>
      ) : null}

      {feedback ? (
        <div className="print-hidden">
          <Alert tone={feedback.tone}>{feedback.message}</Alert>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Printable QR Placard */}
        <div className="lg:col-span-6">
          <div
            id="qr-printable-placard"
            className="mx-auto flex max-w-md flex-col items-center rounded-md border border-line bg-white p-8 text-center shadow-[0_1px_3px_rgba(37,44,40,0.04)]"
          >
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-forest">
              PharmaSite
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-ink">
              {pharmacyName}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Scan to view our pharmacy
            </p>

            {/* High-contrast server-generated QR code (quiet zone = 4 modules) */}
            <div
              className="mt-6 w-60 max-w-full rounded-sm border border-line bg-white p-2 sm:w-64"
              aria-label={`QR code linking to ${canonicalUrl}`}
            >
              <img
                src={pngDataUrl}
                alt={`QR code for ${pharmacyName}`}
                className="block h-auto w-full"
              />
            </div>

            <p className="mt-5 break-all text-xs font-medium text-ink">
              {canonicalUrl}
            </p>
            <p className="mt-2 text-[11px] text-ink-secondary">
              View pharmacy profile, registered pharmacists, and published availability updates.
            </p>
          </div>
        </div>

        {/* Download, Copy, Share & Print Controls (hidden when printing) */}
        <div className="print-hidden space-y-5 lg:col-span-6">
          <Card>
            <CardHeader>
              <CardTitle>Public Storefront URL</CardTitle>
              <CardDescription>
                Canonical link encoded in your pharmacy QR code
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 break-all rounded-sm border border-line bg-background px-3 py-2 text-xs text-ink">
                  {canonicalUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyUrl}
                  aria-label="Copy public storefront URL"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-forest" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy URL</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleShare}
                  aria-label="Share storefront link"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>{canNativeShare ? "Share Storefront" : "Copy Share Link"}</span>
                </Button>
                <a
                  href={canonicalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonStyles({ variant: "outline", size: "sm" })}
                >
                  <span>Open Storefront</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Download &amp; Print</CardTitle>
              <CardDescription>
                Generated locally with error correction level M and quiet zone for reliable scanning
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={handleDownloadPng}
                  aria-label="Download QR code as PNG image"
                >
                  <Download className="h-4 w-4" />
                  <span>Download PNG</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleDownloadSvg}
                  aria-label="Download QR code as SVG vector"
                >
                  <Download className="h-4 w-4" />
                  <span>Download SVG</span>
                </Button>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="md"
                className="w-full"
                onClick={handlePrint}
                aria-label="Print QR counter placard"
              >
                <Printer className="h-4 w-4" />
                <span>Print Storefront Placard</span>
              </Button>

              <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-ink-secondary">
                PNG exports at 1024 × 1024 px for digital sharing and flyers. SVG is ideal for crisp counter-stand printing. No private licence documents, internal IDs, or admin URLs are included.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
