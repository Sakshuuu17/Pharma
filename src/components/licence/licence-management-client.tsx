"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  Pencil,
  Upload,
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
  getLicenceDocumentSignedUrlAction,
  updateLicenceDetailsAction,
  uploadLicenceDocumentAction,
  type LicenceActionState,
} from "@/lib/licence/actions";
import type { LicenceExpiryState } from "@/lib/licence/expiry";
import { formatDateIN } from "@/lib/utils";

export interface LicencePageData {
  id: string;
  slug: string;
  drug_licence_number: string | null;
  licence_type: string | null;
  licence_issued_at: string | null;
  licence_expires_at: string | null;
  licence_issuing_authority: string | null;
  licence_document_path: string | null;
  licence_verification_status: string;
  licence_verified_at: string | null;
  licence_is_published: boolean;
}

const initialState: LicenceActionState = { status: "idle" };

export function LicenceManagementClient({
  licence,
  expiry,
  canEdit,
  role,
}: {
  licence: LicencePageData;
  expiry: LicenceExpiryState;
  canEdit: boolean;
  role: string;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [viewError, setViewError] = useState<string | null>(null);
  const [isOpeningDoc, startOpenDoc] = useTransition();

  const [detailsState, detailsAction, isSavingDetails] = useActionState(
    updateLicenceDetailsAction,
    initialState
  );

  const [uploadState, uploadAction, isUploading] = useActionState(
    uploadLicenceDocumentAction,
    initialState
  );

  useEffect(() => {
    if (detailsState.status === "success" && detailsState.savedAt) {
      setIsEditing(false);
      router.refresh();
    }
  }, [detailsState.status, detailsState.savedAt, router]);

  useEffect(() => {
    if (uploadState.status === "success" && uploadState.savedAt) {
      router.refresh();
    }
  }, [uploadState.status, uploadState.savedAt, router]);

  function handleOpenDocument() {
    setViewError(null);
    startOpenDoc(async () => {
      const result = await getLicenceDocumentSignedUrlAction();
      if (!result.ok || !result.url) {
        setViewError(result.error ?? "Unable to open licence document.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    });
  }

  const verificationTone =
    licence.licence_verification_status === "verified"
      ? "verified"
      : licence.licence_verification_status === "rejected"
        ? "danger"
        : "pending";

  const expiryTone =
    expiry.status === "expired"
      ? "danger"
      : expiry.status === "expiring_soon"
        ? "pending"
        : expiry.status === "active"
          ? "verified"
          : "neutral";

  const fileName = licence.licence_document_path
    ? licence.licence_document_path.split("/").pop() ?? "licence-document"
    : null;

  const err = detailsState.fieldErrors ?? {};

  return (
    <div className="space-y-6">
      {!canEdit ? (
        <Alert tone="info" title={`Read-only editing (${role} role)`}>
          Only pharmacy <strong>owner</strong> and <strong>manager</strong> accounts can edit licence metadata or upload supporting documents. You may view the uploaded document if available.
        </Alert>
      ) : null}

      {expiry.status === "expired" ? (
        <Alert tone="danger" title="Licence expiry date has passed">
          {expiry.label}. Update your renewed licence details and upload the supporting renewal document. This status is calculated from the recorded expiry date only.
        </Alert>
      ) : expiry.status === "expiring_soon" ? (
        <Alert tone="warning" title="Licence expiry approaching">
          {expiry.label}. Prepare your renewal documentation in advance.
        </Alert>
      ) : null}

      {detailsState.status === "error" && detailsState.message ? (
        <Alert tone="danger">{detailsState.message}</Alert>
      ) : null}
      {detailsState.status === "success" && detailsState.message ? (
        <Alert tone="success">{detailsState.message}</Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Licence Details Form */}
        <div className="lg:col-span-2">
          <form action={detailsAction} key={licence.id + (detailsState.savedAt ?? "")}>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Drug Licence Information
                    </CardTitle>
                    <CardDescription>
                      Entered information is separate from independent document verification.
                    </CardDescription>
                  </div>

                  {canEdit ? (
                    isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSavingDetails}
                        onClick={() => setIsEditing(false)}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsEditing(true)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit Details</span>
                      </Button>
                    )
                  ) : (
                    <StatusBadge tone="neutral">
                      <Lock className="mr-1 h-3 w-3" />
                      Read-Only
                    </StatusBadge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="drug_licence_number">
                      Drug licence number *
                    </Label>
                    <Input
                      id="drug_licence_number"
                      name="drug_licence_number"
                      defaultValue={licence.drug_licence_number ?? ""}
                      placeholder="e.g. UP-LKO-20B-001234"
                      disabled={!isEditing || isSavingDetails}
                      required
                    />
                    {err.drug_licence_number ? (
                      <p className="text-xs text-status-danger-text">
                        {err.drug_licence_number}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="licence_type">Licence type / category</Label>
                    <Input
                      id="licence_type"
                      name="licence_type"
                      defaultValue={licence.licence_type ?? ""}
                      placeholder="e.g. Form 20B / 21B"
                      disabled={!isEditing || isSavingDetails}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="licence_issuing_authority">
                    Issuing authority
                  </Label>
                  <Input
                    id="licence_issuing_authority"
                    name="licence_issuing_authority"
                    defaultValue={licence.licence_issuing_authority ?? ""}
                    placeholder="e.g. Assistant Commissioner (Drugs), UP FSDA"
                    disabled={!isEditing || isSavingDetails}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="licence_issued_at">Issue date</Label>
                    <Input
                      id="licence_issued_at"
                      name="licence_issued_at"
                      type="date"
                      defaultValue={licence.licence_issued_at ?? ""}
                      disabled={!isEditing || isSavingDetails}
                    />
                    {err.licence_issued_at ? (
                      <p className="text-xs text-status-danger-text">
                        {err.licence_issued_at}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="licence_expires_at">Expiry date</Label>
                    <Input
                      id="licence_expires_at"
                      name="licence_expires_at"
                      type="date"
                      defaultValue={licence.licence_expires_at ?? ""}
                      disabled={!isEditing || isSavingDetails}
                    />
                    {err.licence_expires_at ? (
                      <p className="text-xs text-status-danger-text">
                        {err.licence_expires_at}
                      </p>
                    ) : null}
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-sm border border-line bg-background p-3.5 text-xs">
                  <input
                    type="checkbox"
                    name="licence_is_published"
                    defaultChecked={licence.licence_is_published}
                    disabled={!isEditing || isSavingDetails}
                    className="mt-0.5 h-4 w-4 accent-[#174B38]"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-ink">
                      Approve licence metadata for public storefront display
                    </span>
                    <span className="block text-ink-secondary">
                      When enabled, licence number, type, dates, issuing authority, and verification status may appear on your public page. The uploaded document file is <strong>never</strong> made public.
                    </span>
                  </span>
                </label>

                {isEditing && canEdit ? (
                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSavingDetails}
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isSavingDetails}>
                      {isSavingDetails ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        "Save Licence Details"
                      )}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </form>
        </div>

        {/* Right Column: Verification Status & Private Document Upload */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Status Overview</CardTitle>
              <CardDescription>
                Self-entry never grants verified status
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Verification</span>
                <StatusBadge tone={verificationTone}>
                  {licence.licence_verification_status}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Expiry state</span>
                <StatusBadge tone={expiryTone}>{expiry.status}</StatusBadge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Public display</span>
                <StatusBadge
                  tone={licence.licence_is_published ? "published" : "entered"}
                >
                  {licence.licence_is_published ? "Approved" : "Hidden"}
                </StatusBadge>
              </div>
              {licence.licence_verified_at ? (
                <div className="flex items-center justify-between border-t border-line pt-2.5">
                  <span className="text-ink-secondary">Verified on</span>
                  <span className="font-medium text-ink">
                    {formatDateIN(licence.licence_verified_at)}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-forest" />
                <span>Supporting Document</span>
              </CardTitle>
              <CardDescription>
                Stored privately in <code className="rounded-sm bg-background px-1 py-0.5 text-[11px] text-ink">compliance-documents</code>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {uploadState.status === "error" && uploadState.message ? (
                <Alert tone="danger">{uploadState.message}</Alert>
              ) : null}
              {uploadState.status === "success" && uploadState.message ? (
                <Alert tone="success">{uploadState.message}</Alert>
              ) : null}
              {viewError ? <Alert tone="danger">{viewError}</Alert> : null}

              {licence.licence_document_path ? (
                <div className="space-y-2.5 rounded-sm border border-line bg-background p-3 text-xs">
                  <p className="truncate font-medium text-ink">{fileName}</p>
                  <p className="text-[11px] text-ink-secondary">
                    Private object · Accessible only via short-lived signed URL (2 min TTL).
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleOpenDocument}
                    disabled={isOpeningDoc}
                    className="w-full"
                  >
                    {isOpeningDoc ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Generating link...</span>
                      </>
                    ) : (
                      <>
                        <span>View Document</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-ink-secondary">
                  No supporting document uploaded yet.
                </p>
              )}

              {canEdit ? (
                <form
                  action={uploadAction}
                  className="space-y-3 border-t border-line pt-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="document">
                      {licence.licence_document_path
                        ? "Replace document"
                        : "Upload document"}
                    </Label>
                    <input
                      id="document"
                      name="document"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      required
                      disabled={isUploading}
                      className="block w-full rounded-sm border border-line bg-surface px-2.5 py-2 text-xs text-ink file:mr-3 file:rounded-sm file:border-0 file:bg-sage file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-forest"
                    />
                    <p className="text-[11px] text-ink-secondary">
                      PDF, JPEG, PNG, or WEBP · Max 10 MB
                    </p>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="w-full"
                    disabled={isUploading}
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Uploading...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {licence.licence_document_path
                            ? "Upload Replacement"
                            : "Upload Securely"}
                        </span>
                      </>
                    )}
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
