"use client";

import { Bell, CheckCheck, PackageX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/components/providers/store-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { relativeTime } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";

export function NotificationsMenu() {
  const { db, actions } = useStore();
  const list = [...db.notifications].sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
  const unread = db.notifications.filter((n) => !n.read).length;
  return (
    <Popover>
      <PopoverTrigger className="relative flex size-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
        <Bell className="size-[18px]" />
        {unread > 0 ? <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white">{unread}</span> : null}
      </PopoverTrigger>
      <PopoverContent className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            <p className="text-xs text-muted-foreground">{unread} unread · generated from stock levels</p>
          </div>
          {unread > 0 ? (
            <button className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => actions.markAllNotificationsRead()}>
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          ) : null}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {list.length === 0 ? (
            <EmptyState icon={<Bell />} title="You're all caught up" description="Low-stock alerts will appear here automatically." />
          ) : (
            list.map((n) => (
              <Link
                key={n.id}
                href={n.productId ? `/inventory?product=${n.productId}` : "/inventory"}
                onClick={() => actions.markNotificationRead(n.id)}
                className={cn("flex gap-3 border-b border-border px-4 py-3 last:border-0 hover:bg-slate-50", !n.read && "bg-brand-50/40")}
              >
                <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", n.type === "out_of_stock" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600")}>
                  {n.type === "out_of_stock" ? <PackageX className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", n.read ? "text-slate-600" : "font-medium text-slate-900")}>{n.message}</span>
                  <span className="text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
                </span>
                {!n.read ? <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-500" /> : null}
              </Link>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
