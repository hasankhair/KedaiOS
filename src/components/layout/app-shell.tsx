"use client";

import { Menu, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { type ReactNode, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { NotificationsMenu } from "./notifications-menu";
import { SidebarBody } from "./sidebar";

const COLLAPSE_KEY = "kedaios:ui:sidebar-collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => window.localStorage.getItem(COLLAPSE_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-[68px]" : "w-64")}>
        <SidebarBody collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>

      <D.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-navy-950/50 lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 w-72 shadow-pop lg:hidden" aria-describedby={undefined}>
            <D.Title className="sr-only">Navigation</D.Title>
            <SidebarBody collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-white/85 px-4 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <div className="lg:hidden [&_div]:text-slate-900">
            <Link href="/" aria-label="KedaiOS home" className="[&_.text-white]:text-slate-900">
              <Logo />
            </Link>
          </div>
          <div className="flex-1" />
          <Link href="/settings#data" title="Data is stored in this browser. Connect Supabase for production storage.">
            <Badge tone="warning" className="hidden sm:inline-flex">
              <span className="size-1.5 rounded-full bg-amber-500" /> Demo Mode · data saved in this browser
            </Badge>
            <Badge tone="warning" className="sm:hidden">Demo</Badge>
          </Link>
          {pathname !== "/brain" ? (
            <Button asChild size="sm" className="hidden md:inline-flex">
              <Link href="/brain">
                <Sparkles /> Capture with AI
              </Link>
            </Button>
          ) : null}
          <NotificationsMenu />
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
