import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { StatusBadge } from "@/components/ui/status-badge";

export interface AdminPlaceholderViewProps {
  eyebrow: string;
  title: string;
  description: string;
  plannedScope: string[];
  tableName: string;
  disclosureNote: string;
}

/**
 * Honest Phase 1 architectural scaffold for admin modules.
 * Displays planned schema bindings and lifecycle rules without fake data or mock mutations.
 */
export function AdminPlaceholderView({
  eyebrow,
  title,
  description,
  plannedScope,
  tableName,
  disclosureNote,
}: AdminPlaceholderViewProps) {
  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={<StatusBadge tone="pending">Phase 2 Module</StatusBadge>}
      />

      <div className="grid gap-5 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>Planned Functional Scope</CardTitle>
            <CardDescription>
              Wired to Supabase table <code className="rounded-sm bg-background px-1 py-0.5 text-[11px] text-ink">{tableName}</code> under tenant-scoped RLS.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm text-ink">
              {plannedScope.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-forest" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verification &amp; Publication</CardTitle>
            <CardDescription>State separation policy</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge tone="entered">Entered</StatusBadge>
              <StatusBadge tone="verified">Verified</StatusBadge>
              <StatusBadge tone="published">Published</StatusBadge>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {disclosureNote}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
