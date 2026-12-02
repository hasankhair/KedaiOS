import { BarChart3, Brain, FileText, LayoutDashboard, Package, Receipt, Settings, ShoppingBag, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";

export interface NavItem {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

export const NAV: NavItem[] = [
  { href: "/", labelKey: "nav.overview", icon: LayoutDashboard, match: (p) => p === "/" },
  { href: "/brain", labelKey: "nav.brain", icon: Brain, match: (p) => p.startsWith("/brain") },
  { href: "/orders", labelKey: "nav.orders", icon: ShoppingBag, match: (p) => p.startsWith("/orders") },
  { href: "/inventory", labelKey: "nav.inventory", icon: Package, match: (p) => p.startsWith("/inventory") },
  { href: "/expenses", labelKey: "nav.expenses", icon: Receipt, match: (p) => p.startsWith("/expenses") },
  { href: "/invoices", labelKey: "nav.invoices", icon: FileText, match: (p) => p.startsWith("/invoices") },
  { href: "/reports", labelKey: "nav.reports", icon: BarChart3, match: (p) => p.startsWith("/reports") },
  { href: "/settings", labelKey: "nav.settings", icon: Settings, match: (p) => p.startsWith("/settings") },
];
