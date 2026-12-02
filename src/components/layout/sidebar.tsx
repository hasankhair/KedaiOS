"use client";

import { PanelLeftClose, PanelLeftOpen, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/components/providers/store-provider";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { NAV } from "./nav";
import { UserMenu } from "./user-menu";

export function SidebarBody({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { db } = useStore();
  const lang = db.settings.language;
  const lowCount = db.notifications.filter((n) => !n.read).length;
  const pendingCount = db.orders.filter((o) => o.status === "pending").length;

  return (
    <div className="flex h-full flex-col bg-navy-900 text-slate-300">
      <div className={cn("flex h-16 items-center border-b border-white/5 px-4", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/" onClick={onNavigate} aria-label="KedaiOS home">
          <Logo collapsed={collapsed} />
        </Link>
        {onToggle && !collapsed ? (
          <button onClick={onToggle} className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label={translate(lang, "common.collapse")} title={translate(lang, "common.collapse")}>
            <PanelLeftClose className="size-4" />
          </button>
        ) : null}
      </div>

      <div className={cn("px-3 pt-4", collapsed && "px-2")}>
        <div className={cn("flex items-center gap-2.5 rounded-xl border border-white/5 bg-white/[0.03] p-2.5", collapsed && "justify-center p-2")} title={db.business.name}>
          <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/10 text-white">
            {db.business.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={db.business.logoDataUrl} alt="" className="size-full object-cover" />
            ) : (
              <Store className="size-4" />
            )}
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-white">{db.business.name}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
                <span className="size-1.5 rounded-full bg-amber-400" />
                {translate(lang, "common.demoMode")} · Local storage
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <nav className={cn("mt-4 flex-1 space-y-0.5 overflow-y-auto px-3", collapsed && "px-2")} aria-label="Main">
        {NAV.map((item) => {
          const active = item.match(pathname);
          const label = translate(lang, item.labelKey);
          const count = item.href === "/orders" ? pendingCount : item.href === "/inventory" ? lowCount : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              title={collapsed ? label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
                collapsed && "justify-center px-2",
              )}
            >
              {active ? <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-brand-400" /> : null}
              <item.icon className={cn("size-[18px] shrink-0", active ? "text-brand-300" : "text-slate-500 group-hover:text-slate-300")} />
              {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
              {!collapsed && count > 0 ? (
                <span className={cn("rounded-full px-1.5 text-[10px] font-semibold leading-4", item.href === "/inventory" ? "bg-amber-400/15 text-amber-300" : "bg-brand-500/20 text-brand-200")}>{count}</span>
              ) : null}
              {item.href === "/brain" && !collapsed ? <span className="rounded bg-brand-500/20 px-1 text-[9px] font-semibold uppercase tracking-wide text-brand-200">AI</span> : null}
            </Link>
          );
        })}
      </nav>

      <div className={cn("border-t border-white/5 p-3", collapsed && "p-2")}>
        {onToggle && collapsed ? (
          <button onClick={onToggle} className="mb-2 flex w-full justify-center rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-white" aria-label={translate(lang, "common.expand")} title={translate(lang, "common.expand")}>
            <PanelLeftOpen className="size-4" />
          </button>
        ) : null}
        <UserMenu collapsed={collapsed} />
      </div>
    </div>
  );
}
