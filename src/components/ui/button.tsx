import * as React from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-forest text-white border border-forest shadow-[0_1px_2px_rgba(23,75,56,0.16)] hover:bg-forest-hover hover:border-forest-hover",
  secondary:
    "bg-sage text-forest border border-sage hover:bg-sage-muted hover:border-line-strong",
  outline:
    "bg-surface text-ink border border-line hover:bg-background hover:border-line-strong",
  ghost:
    "bg-transparent text-ink-secondary border border-transparent hover:text-ink hover:bg-sage-muted",
  danger:
    "bg-status-danger-bg text-status-danger-text border border-status-danger-border hover:bg-[#efe0de]",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-sm",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-sm font-medium whitespace-nowrap transition-colors active:translate-y-[0.5px] disabled:opacity-50 disabled:pointer-events-none cursor-pointer",
    variantClasses[variant],
    sizeClasses[size],
    className
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={buttonStyles({ variant, size, className })}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
