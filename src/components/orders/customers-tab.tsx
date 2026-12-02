"use client";

import { MoreHorizontal, Pencil, Plus, Search, ShoppingBag, Trash2, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/components/providers/store-provider";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, todayBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Customer } from "@/lib/domain/schemas";
import { customerStats } from "@/lib/services/analytics.service";
import { type CustomerInput, zCustomerInput } from "@/lib/services/catalog.service";

interface Row {
  customer: Customer;
  orders: number;
  bookedSen: number;
  lastOrderAt: string | null;
  totalOrders: number;
}

export function CustomersTab() {
  const { db, actions } = useStore();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  const rows = useMemo<Row[]>(() => {
    const stats = new Map(
      customerStats(db, { start: "2000-01-01", end: todayBusinessDate() })
        .filter((s) => s.customerId)
        .map((s) => [s.customerId as string, s]),
    );
    const allCounts = new Map<string, number>();
    for (const o of db.orders) if (o.customerId) allCounts.set(o.customerId, (allCounts.get(o.customerId) ?? 0) + 1);
    return db.customers
      .map((c) => {
        const s = stats.get(c.id);
        return { customer: c, orders: s?.orders ?? 0, bookedSen: s?.bookedSen ?? 0, lastOrderAt: s?.lastOrderAt ?? null, totalOrders: allCounts.get(c.id) ?? 0 };
      })
      .sort((a, b) => b.orders - a.orders || a.customer.name.localeCompare(b.customer.name));
  }, [db]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    const digits = q.replace(/\D/g, "");
    return rows.filter(
      (r) =>
        r.customer.name.toLowerCase().includes(q) ||
        r.customer.email.toLowerCase().includes(q) ||
        r.customer.address.toLowerCase().includes(q) ||
        (digits.length >= 3 && r.customer.phone.replace(/\D/g, "").includes(digits)),
    );
  }, [rows, query]);

  const rowMenu = (r: Row) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.customer.name}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => router.push(`/orders/new?customer=${r.customer.id}`)}>
          <ShoppingBag /> New order
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setEditing(r.customer)}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => setDeleting(r.customer)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search customers" placeholder="Search name, phone, email or address" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Button onClick={() => setEditing("new")}>
          <UserPlus /> Add customer
        </Button>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          rows.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title="No customers yet"
              description="Customers are added automatically when you create orders, or you can add them here."
              action={
                <Button onClick={() => setEditing("new")}>
                  <Plus /> Add customer
                </Button>
              }
            />
          ) : (
            <EmptyState icon={<Search />} title="No customers match your search" />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <tr>
                    <TH>Customer</TH>
                    <TH>Phone</TH>
                    <TH className="text-right">Orders</TH>
                    <TH className="text-right">Total booked</TH>
                    <TH>Last order</TH>
                    <TH className="w-10">
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <tbody>
                  {filtered.map((r) => (
                    <TR key={r.customer.id} className="hover:bg-slate-50">
                      <TD>
                        <div className="font-medium text-slate-900">{r.customer.name}</div>
                        {r.customer.address ? <div className="max-w-72 truncate text-xs text-muted-foreground">{r.customer.address}</div> : null}
                      </TD>
                      <TD className="whitespace-nowrap">{r.customer.phone || "—"}</TD>
                      <TD className="tabular text-right">{r.orders}</TD>
                      <TD className="tabular text-right font-medium text-slate-900">{formatRM(r.bookedSen)}</TD>
                      <TD className="tabular whitespace-nowrap">{r.lastOrderAt ? formatDate(r.lastOrderAt) : "—"}</TD>
                      <TD className="text-right">{rowMenu(r)}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {filtered.map((r) => (
                <li key={r.customer.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{r.customer.name}</p>
                    <p className="text-xs text-muted-foreground">{r.customer.phone || "No phone"}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      {r.orders} order(s) · {formatRM(r.bookedSen)}
                      {r.lastOrderAt ? ` · last ${formatDate(r.lastOrderAt)}` : ""}
                    </p>
                  </div>
                  {rowMenu(r)}
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              Orders and totals count received orders (excluding drafts and cancelled), all time. <Link href="/reports" className="text-brand-700 hover:underline">See customer reports</Link>
            </p>
          </>
        )}
      </Card>

      <CustomerDialog
        key={editing === "new" ? "new" : (editing?.id ?? "none")}
        customer={editing}
        onClose={() => setEditing(null)}
        onSave={(input) => {
          const result =
            editing && editing !== "new"
              ? runAction(() => actions.updateCustomer(editing.id, input), "Customer updated")
              : runAction(() => actions.createCustomer(input), (c) => `${c.name} added`);
          if (result) setEditing(null);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "customer"}?`}
        description="This removes the customer from your list. Customers with orders cannot be deleted, so their order history stays intact."
        confirmLabel="Delete customer"
        onConfirm={() => {
          if (deleting) runAction(() => actions.deleteCustomer(deleting.id), `${deleting.name} deleted`);
        }}
      />
    </div>
  );
}

function CustomerDialog({
  customer,
  onClose,
  onSave,
}: {
  customer: Customer | "new" | null;
  onClose: () => void;
  onSave: (input: CustomerInput) => void;
}) {
  const initial = customer && customer !== "new" ? customer : null;
  const [form, setForm] = useState<CustomerInput>({
    name: initial?.name ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    address: initial?.address ?? "",
    notes: initial?.notes ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof CustomerInput, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = zCustomerInput.safeParse(form);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    onSave(parsed.data);
  };

  return (
    <Dialog open={customer !== null} onOpenChange={(o) => !o && onClose()}>
      {customer !== null ? (
        <DialogContent
          title={initial ? "Edit customer" : "Add customer"}
          description="Customer details are copied onto new orders and invoices."
          footer={
            <>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" form="customer-form">
                {initial ? "Save changes" : "Add customer"}
              </Button>
            </>
          }
        >
          <form id="customer-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
            <Field label="Name" htmlFor="cus-name" error={errors.name} required className="sm:col-span-2">
              <Input id="cus-name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name || undefined} autoFocus />
            </Field>
            <Field label="Phone" htmlFor="cus-phone" error={errors.phone}>
              <Input id="cus-phone" type="tel" placeholder="012-345 6789" value={form.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone || undefined} />
            </Field>
            <Field label="Email" htmlFor="cus-email" error={errors.email}>
              <Input id="cus-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email || undefined} />
            </Field>
            <Field label="Address" htmlFor="cus-address" error={errors.address} className="sm:col-span-2">
              <Textarea id="cus-address" className="min-h-16" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="Notes" htmlFor="cus-notes" error={errors.notes} className="sm:col-span-2">
              <Textarea id="cus-notes" className="min-h-16" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
