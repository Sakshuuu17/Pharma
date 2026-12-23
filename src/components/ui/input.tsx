import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex h-10 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/65 transition-colors hover:border-line-strong focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest/20 disabled:cursor-not-allowed disabled:bg-background disabled:opacity-70",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
