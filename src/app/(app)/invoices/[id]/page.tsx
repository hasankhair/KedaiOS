import type { Metadata } from "next";
import { InvoiceDetailPage } from "@/components/invoices/invoice-detail";

export const metadata: Metadata = { title: "Invoice" };

export default function Page() {
  return <InvoiceDetailPage />;
}
