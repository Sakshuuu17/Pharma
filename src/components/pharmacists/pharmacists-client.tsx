"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Lock,
  Pencil,
  Plus,
  Star,
  Trash2,
  Upload,
  UserCheck,
  UserX,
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
  createPharmacistAction,
  removePharmacistPhotoAction,
  setPharmacistActiveAction,
  setPrimaryPharmacistAction,
  updatePharmacistAction,
  uploadPharmacistPhotoAction,
  type PharmacistActionState,
} from "@/lib/pharmacists/actions";

export interface PharmacistRow {
  id: string;
  full_name: string;
  registration_number: string;
  qualification: string | null;
  state_council: string;
  registration_valid_until: string | null;
  role_title: string | null;
  duty_hours: string | null;
  is_primary: boolean;
  is_active: boolean;
  photo_storage_path: string | null;
  photo_url: string | null;
  verification_status: string;
  is_published: boolean;
}

const initialState: PharmacistActionState = { status: "idle" };

function PharmacistForm({
  mode,
  pharmacist,
  onDone,
}: {
  mode: "create" | "edit";
  pharmacist?: PharmacistRow;
  onDone: () => void;
}) {
  const router = useRouter();
  const actionFn =
    mode === "create" ? createPharmacistAction : updatePharmacistAction;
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
              {mode === "create" ? "Add Pharmacist" : `Edit ${pharmacist?.full_name}`}
            </CardTitle>
            <CardDescription>
              Registration details are saved unverified until independently checked.
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {mode === "edit" && pharmacist ? (
            <input type="hidden" name="id" value={pharmacist.id} />
          ) : null}

          {state.status === "error" && state.message ? (
            <Alert tone="danger">{state.message}</Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="full_name">Full name *</Label>
              <Input
                id="full_name"
                name="full_name"
                defaultValue={pharmacist?.full_name ?? ""}
                placeholder="e.g. Dr. Rajesh Kumar"
                required
                disabled={isPending}
              />
              {err.full_name ? (
                <p className="text-xs text-status-danger-text">{err.full_name}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="registration_number">Registration number *</Label>
              <Input
                id="registration_number"
                name="registration_number"
                defaultValue={pharmacist?.registration_number ?? ""}
                placeholder="e.g. UPPC-12345"
                required
                disabled={isPending}
              />
              {err.registration_number ? (
                <p className="text-xs text-status-danger-text">
                  {err.registration_number}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qualification">Qualification</Label>
              <Input
                id="qualification"
                name="qualification"
                defaultValue={pharmacist?.qualification ?? ""}
                placeholder="e.g. B.Pharm, D.Pharm"
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="state_council">State council *</Label>
              <Input
                id="state_council"
                name="state_council"
                defaultValue={
                  pharmacist?.state_council ?? "Uttar Pradesh Pharmacy Council"
                }
                required
                disabled={isPending}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="role_title">Role title</Label>
              <Input
                id="role_title"
                name="role_title"
                defaultValue={pharmacist?.role_title ?? ""}
                placeholder="e.g. Chief Pharmacist"
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="duty_hours">Duty hours</Label>
              <Input
                id="duty_hours"
                name="duty_hours"
                defaultValue={pharmacist?.duty_hours ?? ""}
                placeholder="e.g. 9 AM – 6 PM"
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="registration_valid_until">Valid until</Label>
              <Input
                id="registration_valid_until"
                name="registration_valid_until"
                type="date"
                defaultValue={pharmacist?.registration_valid_until ?? ""}
                disabled={isPending}
              />
            </div>
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-sm border border-line bg-background p-3 text-xs">
              <input
                type="checkbox"
                name="is_primary"
                defaultChecked={pharmacist?.is_primary ?? false}
                disabled={isPending}
                className="mt-0.5 h-4 w-4 accent-[#174B38]"
              />
              <span>
                <span className="block font-medium text-ink">
                  Designate as primary pharmacist
                </span>
                <span className="block text-ink-secondary">
                  Replaces any previous primary pharmacist atomically.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-sm border border-line bg-background p-3 text-xs">
              <input
                type="checkbox"
                name="is_published"
                defaultChecked={pharmacist?.is_published ?? false}
                disabled={isPending}
                className="mt-0.5 h-4 w-4 accent-[#174B38]"
              />
              <span>
                <span className="block font-medium text-ink">
                  Approve for public storefront
                </span>
                <span className="block text-ink-secondary">
                  Visible only while the pharmacist and pharmacy are active.
                </span>
              </span>
            </label>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-line pt-4">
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
                "Add Pharmacist"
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

function PhotoUploadInline({
  pharmacistId,
  canUpload,
  hasPhoto,
  onPhotoRemoved,
}: {
  pharmacistId: string;
  canUpload: boolean;
  hasPhoto: boolean;
  onPhotoRemoved: (id: string) => void;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    uploadPharmacistPhotoAction,
    initialState
  );
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removeStatus, setRemoveStatus] = useState<
    "idle" | "error" | "success"
  >("idle");
  const [removeMessage, setRemoveMessage] = useState<string | null>(null);
  const [isRemoving, startRemoveTransition] = useTransition();

  useEffect(() => {
    if (state.status === "success" && state.savedAt) {
      setRemoveStatus("idle");
      setRemoveMessage(null);
      setConfirmRemove(false);
      router.refresh();
    }
  }, [state.status, state.savedAt, router]);

  function handleConfirmRemove() {
    setRemoveStatus("idle");
    setRemoveMessage(null);
    startRemoveTransition(async () => {
      const res = await removePharmacistPhotoAction(pharmacistId);
      if (!res.ok) {
        setRemoveStatus("error");
        setRemoveMessage(res.error ?? "Unable to remove photograph.");
        setConfirmRemove(false);
        return;
      }
      setConfirmRemove(false);
      setRemoveStatus("success");
      setRemoveMessage("Photograph removed.");
      onPhotoRemoved(pharmacistId);
      router.refresh();
    });
  }

  const busy = isPending || isRemoving;

  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {canUpload ? (
          <form action={formAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={pharmacistId} />
            <input
              type="file"
              name="photo"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              required
              disabled={busy}
              className="text-xs text-ink-secondary file:mr-2 file:rounded-sm file:border-0 file:bg-sage file:px-2 file:py-1 file:text-xs file:font-medium file:text-forest"
            />
            <Button type="submit" variant="outline" size="sm" disabled={busy}>
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Upload Photo</span>
            </Button>
          </form>
        ) : (
          <span className="text-xs text-ink-secondary">
            Reactivate pharmacist to upload a new photograph.
          </span>
        )}

        {hasPhoto && !confirmRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setRemoveStatus("idle");
              setRemoveMessage(null);
              setConfirmRemove(true);
            }}
            className="text-status-danger-text hover:bg-status-danger-bg hover:text-status-danger-text"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Photo</span>
          </Button>
        ) : null}
      </div>

      {hasPhoto && confirmRemove ? (
        <div
          role="alertdialog"
          aria-label="Confirm photograph removal"
          className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2"
        >
          <p className="text-xs text-status-danger-text">
            Remove this pharmacist&apos;s photograph? This cannot be undone.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRemoving}
              onClick={() => setConfirmRemove(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRemoving}
              onClick={handleConfirmRemove}
              className="border-status-danger-border bg-surface text-status-danger-text hover:bg-status-danger-bg"
            >
              {isRemoving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>{isRemoving ? "Removing..." : "Confirm Remove"}</span>
            </Button>
          </div>
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <p className="text-xs text-status-danger-text">{state.message}</p>
      ) : null}
      {state.status === "success" && state.message ? (
        <p className="text-xs text-status-verified-text">{state.message}</p>
      ) : null}
      {removeStatus === "error" && removeMessage ? (
        <p className="text-xs text-status-danger-text">{removeMessage}</p>
      ) : null}
      {removeStatus === "success" && removeMessage ? (
        <p className="text-xs text-status-verified-text">{removeMessage}</p>
      ) : null}
    </div>
  );
}

export function PharmacistsClient({
  pharmacists,
  canEdit,
  role,
}: {
  pharmacists: PharmacistRow[];
  canEdit: boolean;
  role: string;
}) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<PharmacistRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<Set<string>>(
    () => new Set()
  );
  const [removedNoticeIds, setRemovedNoticeIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    // Clear optimistic hide once refreshed server props confirm photo removal.
    setRemovedPhotoIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        const match = pharmacists.find((p) => p.id === id);
        if (match && (match.photo_storage_path || match.photo_url)) {
          next.add(id);
        }
      }
      return next.size === prev.size ? prev : next;
    });
  }, [pharmacists]);

  function handlePhotoRemoved(id: string) {
    setRemovedPhotoIds((prev) => new Set(prev).add(id));
    setRemovedNoticeIds((prev) => new Set(prev).add(id));
  }

  const hasPrimary = pharmacists.some((p) => p.is_primary && p.is_active);

  function handleSetPrimary(id: string) {
    setActionError(null);
    startTransition(async () => {
      const res = await setPrimaryPharmacistAction(id);
      if (!res.ok) {
        setActionError(res.error ?? "Unable to assign primary pharmacist.");
        return;
      }
      router.refresh();
    });
  }

  function handleToggleActive(id: string, nextActive: boolean) {
    setActionError(null);
    startTransition(async () => {
      const res = await setPharmacistActiveAction(id, nextActive);
      if (!res.ok) {
        setActionError(res.error ?? "Unable to update pharmacist status.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {!canEdit ? (
        <Alert tone="info" title={`Read-only view (${role} role)`}>
          Only pharmacy <strong>owner</strong> and <strong>manager</strong> accounts can add, edit, deactivate, or designate pharmacists.
        </Alert>
      ) : null}

      {actionError ? <Alert tone="danger">{actionError}</Alert> : null}

      {!hasPrimary && pharmacists.some((p) => p.is_active) ? (
        <Alert tone="warning" title="No primary pharmacist designated">
          Assign an active pharmacist as primary so patients and reviewers can clearly identify the lead registered pharmacist.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-secondary">
          {pharmacists.length} record{pharmacists.length === 1 ? "" : "s"} ·{" "}
          {pharmacists.filter((p) => p.is_active).length} active
        </p>

        {canEdit && !showCreate && !editing ? (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Pharmacist</span>
          </Button>
        ) : !canEdit ? (
          <StatusBadge tone="neutral">
            <Lock className="mr-1 h-3 w-3" />
            Read-Only
          </StatusBadge>
        ) : null}
      </div>

      {showCreate ? (
        <PharmacistForm mode="create" onDone={() => setShowCreate(false)} />
      ) : null}

      {editing ? (
        <PharmacistForm
          mode="edit"
          pharmacist={editing}
          onDone={() => setEditing(null)}
        />
      ) : null}

      {pharmacists.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm font-medium text-ink">
              No pharmacists added yet
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Add your pharmacy&apos;s registered pharmacists to manage duties and public disclosures.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {pharmacists.map((ph) => (
            <Card key={ph.id} className={!ph.is_active ? "opacity-75" : undefined}>
              <CardContent className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    {ph.photo_url && !removedPhotoIds.has(ph.id) ? (
                      <img
                        src={ph.photo_url}
                        alt={ph.full_name}
                        className="h-14 w-14 shrink-0 rounded-sm border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm border border-line bg-background text-sm font-semibold text-forest">
                        {ph.full_name.slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink">
                          {ph.full_name}
                        </h3>
                        {ph.is_primary ? (
                          <StatusBadge tone="published">Primary</StatusBadge>
                        ) : null}
                        {!ph.is_active ? (
                          <StatusBadge tone="danger">Inactive</StatusBadge>
                        ) : null}
                        <StatusBadge
                          tone={ph.is_published ? "verified" : "entered"}
                        >
                          {ph.is_published ? "Public" : "Private"}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        Reg. No: <span className="font-medium text-ink">{ph.registration_number}</span>
                        {ph.qualification ? ` · ${ph.qualification}` : ""}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {ph.state_council}
                        {ph.role_title ? ` · ${ph.role_title}` : ""}
                        {ph.duty_hours ? ` · ${ph.duty_hours}` : ""}
                      </p>
                    </div>
                  </div>

                  {canEdit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {ph.is_active && !ph.is_primary ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleSetPrimary(ph.id)}
                        >
                          <Star className="h-3.5 w-3.5" />
                          <span>Set Primary</span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => {
                          setShowCreate(false);
                          setEditing(ph);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        type="button"
                        variant={ph.is_active ? "ghost" : "outline"}
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleToggleActive(ph.id, !ph.is_active)}
                      >
                        {ph.is_active ? (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            <span>Deactivate</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Reactivate</span>
                          </>
                        )}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {canEdit &&
                (ph.is_active ||
                  Boolean(ph.photo_storage_path && !removedPhotoIds.has(ph.id))) ? (
                  <PhotoUploadInline
                    pharmacistId={ph.id}
                    canUpload={ph.is_active}
                    hasPhoto={Boolean(
                      ph.photo_storage_path && !removedPhotoIds.has(ph.id)
                    )}
                    onPhotoRemoved={handlePhotoRemoved}
                  />
                ) : canEdit && removedNoticeIds.has(ph.id) ? (
                  <p className="mt-3 border-t border-line pt-3 text-xs text-status-verified-text">
                    Photograph removed.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
