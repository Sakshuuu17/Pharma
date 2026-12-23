import { cn } from "@/lib/utils";

export type StatusTone = "entered" | "verified" | "published" | "pending" | "danger" | "neutral";

const toneClasses: Record<StatusTone, string> = {
  entered: "bg-background text-ink-secondary border-line",
  pending: "bg-status-pending-bg text-status-pending-text border-status-pending-border",
  verified: "bg-status-verified-bg text-status-verified-text border-status-verified-border",
  published: "bg-sage text-forest border-status-verified-border",
  danger: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
  neutral: "bg-surface text-ink-secondary border-line",
};

export interface StatusBadgeProps {
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}

/**
 * Restrained editorial status marker (square/moderately rounded, thin border).
 * Used to distinguish Entered, Verified, and Published states clearly.
 */
export function StatusBadge({
  tone = "neutral",
  children,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase",
        toneClasses[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
