"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Pencil, X } from "lucide-react";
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
  updatePharmacyProfileAction,
  type ProfileActionState,
} from "@/lib/profile/actions";

export interface PharmacyProfileFormData {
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
  is_published: boolean;
  licence_verification_status: string;
}

const initialState: ProfileActionState = { status: "idle" };

export function PharmacyProfileForm({
  profile,
  canEdit,
  role,
}: {
  profile: PharmacyProfileFormData;
  canEdit: boolean;
  role: string;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [state, formAction, isPending] = useActionState(
    updatePharmacyProfileAction,
    initialState
  );

  // Sync server state & return to read view after a successful save
  useEffect(() => {
    if (state.status === "success" && state.savedAt) {
      setIsEditing(false);
      router.refresh();
    }
  }, [state.status, state.savedAt, router]);

  const completionFields = [
    { label: "Pharmacy name", done: Boolean(profile.name) },
    { label: "Legal name", done: Boolean(profile.legal_name) },
    { label: "Tagline", done: Boolean(profile.tagline) },
    { label: "Description", done: Boolean(profile.description) },
    { label: "Contact phone", done: Boolean(profile.phone) },
    { label: "Contact email", done: Boolean(profile.email) },
    { label: "Address line 1", done: Boolean(profile.address_line1) },
    { label: "City", done: Boolean(profile.city) },
    { label: "District", done: Boolean(profile.district) },
    { label: "PIN code", done: Boolean(profile.postal_code) },
  ];

  const completedCount = completionFields.filter((f) => f.done).length;
  const completionPercent = Math.round(
    (completedCount / completionFields.length) * 100
  );

  const err = state.fieldErrors ?? {};

  return (
    <div className="space-y-6">
      {!canEdit ? (
        <Alert tone="info" title={`Read-only view (${role} role)`}>
          Only pharmacy <strong>owner</strong> and <strong>manager</strong> accounts can modify profile information. Contact an owner if updates are needed.
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      {state.status === "success" && state.message ? (
        <Alert tone="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <form action={formAction} key={profile.id + (state.savedAt ?? "")}>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Storefront Identity &amp; Contact
                    </CardTitle>
                    <CardDescription>
                      Public URL slug:{" "}
                      <code className="rounded-sm bg-background px-1 py-0.5 text-[11px] text-ink">
                        /{profile.slug}
                      </code>{" "}
                      (read-only)
                    </CardDescription>
                  </div>

                  {canEdit ? (
                    isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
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
                        <span>Edit Profile</span>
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

              <CardContent className="space-y-6">
                {/* Basic Information */}
                <div className="space-y-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
                    Basic Information
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="name">Pharmacy name *</Label>
                      <Input
                        id="name"
                        name="name"
                        defaultValue={profile.name}
                        disabled={!isEditing || isPending}
                        required
                      />
                      {err.name ? (
                        <p className="text-xs text-status-danger-text">{err.name}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="legal_name">Legal entity name</Label>
                      <Input
                        id="legal_name"
                        name="legal_name"
                        defaultValue={profile.legal_name ?? ""}
                        placeholder="Optional registered business name"
                        disabled={!isEditing || isPending}
                      />
                      {err.legal_name ? (
                        <p className="text-xs text-status-danger-text">
                          {err.legal_name}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="tagline">Short tagline</Label>
                    <Input
                      id="tagline"
                      name="tagline"
                      defaultValue={profile.tagline ?? ""}
                      placeholder="Brief one-line summary shown under your pharmacy name"
                      disabled={!isEditing || isPending}
                    />
                    {err.tagline ? (
                      <p className="text-xs text-status-danger-text">{err.tagline}</p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="description">Description</Label>
                    <textarea
                      id="description"
                      name="description"
                      rows={3}
                      defaultValue={profile.description ?? ""}
                      placeholder="Optional overview of services and pharmacy background"
                      disabled={!isEditing || isPending}
                      className="flex w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/65 transition-colors hover:border-line-strong focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest/20 disabled:cursor-not-allowed disabled:bg-background disabled:opacity-70"
                    />
                    {err.description ? (
                      <p className="text-xs text-status-danger-text">
                        {err.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Contact phone</Label>
                      <Input
                        id="phone"
                        name="phone"
                        type="tel"
                        defaultValue={profile.phone ?? ""}
                        placeholder="+91 522 400 1001"
                        disabled={!isEditing || isPending}
                      />
                      {err.phone ? (
                        <p className="text-xs text-status-danger-text">{err.phone}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="email">Contact email</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        defaultValue={profile.email ?? ""}
                        placeholder="desk@yourpharmacy.in"
                        disabled={!isEditing || isPending}
                      />
                      {err.email ? (
                        <p className="text-xs text-status-danger-text">{err.email}</p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Address Information */}
                <div className="space-y-4 border-t border-line pt-5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-forest">
                    Address Information
                  </p>

                  <div className="space-y-1.5">
                    <Label htmlFor="address_line1">Address line 1</Label>
                    <Input
                      id="address_line1"
                      name="address_line1"
                      defaultValue={profile.address_line1 ?? ""}
                      placeholder="Shop number, building, street"
                      disabled={!isEditing || isPending}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="address_line2">Address line 2</Label>
                    <Input
                      id="address_line2"
                      name="address_line2"
                      defaultValue={profile.address_line2 ?? ""}
                      placeholder="Landmark or locality (optional)"
                      disabled={!isEditing || isPending}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="city">City</Label>
                      <Input
                        id="city"
                        name="city"
                        defaultValue={profile.city ?? ""}
                        placeholder="e.g. Lucknow"
                        disabled={!isEditing || isPending}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="district">District</Label>
                      <Input
                        id="district"
                        name="district"
                        defaultValue={profile.district ?? ""}
                        placeholder="e.g. Lucknow"
                        disabled={!isEditing || isPending}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="state">State *</Label>
                      <Input
                        id="state"
                        name="state"
                        defaultValue={profile.state}
                        disabled={!isEditing || isPending}
                        required
                      />
                      {err.state ? (
                        <p className="text-xs text-status-danger-text">{err.state}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="postal_code">PIN code</Label>
                      <Input
                        id="postal_code"
                        name="postal_code"
                        defaultValue={profile.postal_code ?? ""}
                        placeholder="226010"
                        maxLength={6}
                        disabled={!isEditing || isPending}
                      />
                      {err.postal_code ? (
                        <p className="text-xs text-status-danger-text">
                          {err.postal_code}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {isEditing && canEdit ? (
                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-5">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isPending}>
                      {isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Saving changes...</span>
                        </>
                      ) : (
                        "Save Profile"
                      )}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </form>
        </div>

        {/* Sidebar Summary: Profile Completion & Protected State */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Profile Completion</CardTitle>
                <span className="text-sm font-semibold tabular-nums text-forest">
                  {completionPercent}%
                </span>
              </div>
              <CardDescription>
                {completedCount} of {completionFields.length} fields saved
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-2 w-full overflow-hidden rounded-sm border border-line bg-background">
                <div
                  className="h-full bg-forest transition-all"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
              <ul className="space-y-1.5 text-xs">
                {completionFields.map((field) => (
                  <li
                    key={field.label}
                    className="flex items-center justify-between text-ink-secondary"
                  >
                    <span>{field.label}</span>
                    <span
                      className={
                        field.done ? "font-medium text-forest" : "text-ink-secondary/75"
                      }
                    >
                      {field.done ? "Saved" : "Empty"}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Protected Fields</CardTitle>
              <CardDescription>Managed outside this form</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs text-ink-secondary">
              <div className="flex items-center justify-between">
                <span>Storefront status</span>
                <StatusBadge tone={profile.is_published ? "published" : "entered"}>
                  {profile.is_published ? "Published" : "Draft"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between">
                <span>Licence review</span>
                <StatusBadge
                  tone={
                    profile.licence_verification_status === "verified"
                      ? "verified"
                      : "pending"
                  }
                >
                  {profile.licence_verification_status}
                </StatusBadge>
              </div>
              <p className="border-t border-line pt-2.5 text-[11px] leading-relaxed">
                Verification status, active status, publication state, and URL slug cannot be modified through profile updates.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
