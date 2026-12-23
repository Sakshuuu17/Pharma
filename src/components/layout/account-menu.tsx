"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, LogOut, User } from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";

export function AccountMenu({
  displayName,
  email,
  role,
}: {
  displayName: string;
  email: string | null;
  role: string;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8 items-center gap-2 rounded-sm border border-line bg-surface px-2.5 text-xs text-ink transition-colors hover:border-line-strong cursor-pointer"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <User className="h-3.5 w-3.5 text-ink-secondary" />
        <span className="hidden max-w-[140px] truncate font-medium sm:inline">
          {displayName}
        </span>
        <span className="rounded-sm border border-line bg-background px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-forest">
          {role}
        </span>
        <ChevronDown className="h-3 w-3 text-ink-secondary" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1.5 w-56 rounded-md border border-line bg-surface p-1.5 shadow-[0_4px_12px_rgba(37,44,40,0.08)]"
        >
          <div className="border-b border-line px-2.5 py-2">
            <p className="truncate text-xs font-semibold text-ink">
              {displayName}
            </p>
            {email ? (
              <p className="truncate text-[11px] text-ink-secondary">{email}</p>
            ) : null}
          </div>
          <form action={signOutAction} className="pt-1">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-background hover:text-status-danger-text cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
