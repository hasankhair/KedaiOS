"use client";

import { ChevronsUpDown, PlayCircle, Settings } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/components/providers/store-provider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w) && !["bin", "binti"].includes(w.toLowerCase()))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function UserMenu({ collapsed, dark = true }: { collapsed?: boolean; dark?: boolean }) {
  const { db, actions } = useStore();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors",
          dark ? "hover:bg-white/5" : "hover:bg-slate-100",
          collapsed && "justify-center",
        )}
        aria-label="User menu"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-xs font-semibold text-white">{initials(db.user.name)}</span>
        {!collapsed ? (
          <>
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-sm font-medium", dark ? "text-white" : "text-slate-900")}>{db.user.name}</span>
              <span className="block truncate text-[11px] text-slate-400">{db.user.email}</span>
            </span>
            <ChevronsUpDown className="size-4 text-slate-500" />
          </>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={collapsed ? "start" : "end"} side="top" className="w-60">
        <DropdownMenuLabel>
          Signed in as <span className="font-semibold text-slate-800">{db.user.name}</span>
          <span className="mt-0.5 block font-normal">Owner · demo account (no sign-in required)</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings /> Business settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            actions.showOnboarding();
          }}
          asChild
        >
          <Link href="/">
            <PlayCircle /> Show demo tour
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
