"use client";

import { Plus, ShoppingBag, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CustomersTab } from "./customers-tab";
import { OrdersTab } from "./orders-tab";

type TabValue = "orders" | "customers";

export function OrdersPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: TabValue = params.get("tab") === "customers" ? "customers" : "orders";

  const setTab = (value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value === "customers") next.set("tab", "customers");
    else next.delete("tab");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Every order from WhatsApp, screenshots, voice notes or manual entry. Stock is deducted only when you confirm an order."
        actions={
          <Button asChild>
            <Link href="/orders/new">
              <Plus /> New order
            </Link>
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="orders">
            <ShoppingBag /> Orders
          </TabsTrigger>
          <TabsTrigger value="customers">
            <Users /> Customers
          </TabsTrigger>
        </TabsList>
        <TabsContent value="orders">
          <OrdersTab />
        </TabsContent>
        <TabsContent value="customers">
          <CustomersTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
