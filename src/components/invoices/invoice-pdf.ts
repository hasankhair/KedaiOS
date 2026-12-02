import { formatDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Business, BusinessSettings, Invoice, Payment } from "@/lib/domain/schemas";
import { PAYMENT_METHOD_LABELS } from "@/lib/domain/schemas";
import { balanceDue, PAYMENT_STATUS_LABELS, paymentStatus } from "@/lib/services/invoice.service";
import { formatTaxRate, initials } from "./invoice-document";

/** The standard PDF fonts only cover WinAnsi; replace characters they cannot draw. */
function pdfText(s: string): string {
  return s
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");
}

function imageFormat(dataUrl: string): string | null {
  const m = /^data:image\/(png|jpe?g|webp)/i.exec(dataUrl);
  if (!m) return null;
  const t = m[1].toLowerCase();
  return t === "png" ? "PNG" : t === "webp" ? "WEBP" : "JPEG";
}

/** Builds a real text PDF (not a screenshot) and triggers a download named `<number>.pdf`. */
export async function downloadInvoicePdf(args: {
  invoice: Invoice;
  business: Business;
  settings: BusinessSettings;
  payments: Payment[];
  overdue: boolean;
}): Promise<void> {
  const { invoice, business, settings, payments, overdue } = args;
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 16;
  const right = pageW - M;
  const brand: [number, number, number] = [109, 40, 217];
  const dark: [number, number, number] = [15, 23, 42];
  const muted: [number, number, number] = [100, 116, 139];

  doc.setProperties({ title: `Invoice ${invoice.number}`, author: business.name, creator: "KedaiOS" });

  // Logo or initials mark
  const fmt = business.logoDataUrl ? imageFormat(business.logoDataUrl) : null;
  let logoDrawn = false;
  if (business.logoDataUrl && fmt) {
    try {
      doc.addImage(business.logoDataUrl, fmt, M, M, 18, 18, undefined, "FAST");
      logoDrawn = true;
    } catch {
      logoDrawn = false;
    }
  }
  if (!logoDrawn) {
    doc.setFillColor(...brand);
    doc.roundedRect(M, M, 16, 16, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(pdfText(initials(business.name)), M + 8, M + 10.2, { align: "center" });
  }
  const textX = M + 22;

  // Business block
  doc.setTextColor(...dark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(pdfText(business.name), textX, M + 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  const bizLines: string[] = [];
  if (business.registrationNo) bizLines.push(`Reg. no. ${business.registrationNo}`);
  if (business.address) bizLines.push(...(doc.splitTextToSize(pdfText(business.address), 80) as string[]));
  if (business.phone) bizLines.push(`Tel: ${business.phone}`);
  if (business.email) bizLines.push(business.email);
  if (invoice.taxRateBps > 0 && settings.taxRegistrationNo) bizLines.push(`${invoice.taxLabel || "Tax"} reg. no. ${settings.taxRegistrationNo}`);
  let y = M + 9;
  for (const line of bizLines) {
    doc.text(pdfText(line), textX, y);
    y += 4;
  }

  // Title block
  doc.setTextColor(...dark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("INVOICE", right, M + 6, { align: "right", charSpace: 1.5 });
  doc.setFontSize(10);
  doc.text(pdfText(invoice.number), right, M + 12, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...(overdue ? ([220, 38, 38] as [number, number, number]) : muted));
  doc.text(overdue ? "Overdue" : PAYMENT_STATUS_LABELS[paymentStatus(invoice)], right, M + 17, { align: "right" });

  y = Math.max(y, M + 24) + 4;
  doc.setDrawColor(226, 232, 240);
  doc.line(M, y, right, y);
  y += 7;

  // Bill to + dates
  const blockTop = y;
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);
  doc.setFont("helvetica", "bold");
  doc.text("BILL TO", M, y);
  y += 5;
  doc.setFontSize(10);
  doc.setTextColor(...dark);
  doc.text(pdfText(invoice.customer.name), M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  y += 4.5;
  if (invoice.customer.phone) {
    doc.text(pdfText(invoice.customer.phone), M, y);
    y += 4;
  }
  if (invoice.customer.address) {
    for (const line of doc.splitTextToSize(pdfText(invoice.customer.address), 85) as string[]) {
      doc.text(line, M, y);
      y += 4;
    }
  }

  const dateRows: [string, string][] = [
    ["Invoice date", formatDate(invoice.issueDate)],
    ["Due date", formatDate(invoice.dueDate)],
    ["Balance due", formatRM(balanceDue(invoice))],
  ];
  let dy = blockTop;
  for (const [label, value] of dateRows) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...muted);
    doc.text(label, right - 50, dy);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...dark);
    doc.text(pdfText(value), right, dy, { align: "right" });
    dy += 5;
  }
  y = Math.max(y, dy) + 4;

  // Items
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["#", "Description", "Qty", "Unit price", "Amount"]],
    body: invoice.items.map((i, idx) => [String(idx + 1), pdfText(i.description), String(i.quantity), formatRM(i.unitPriceSen), formatRM(i.quantity * i.unitPriceSen)]),
    theme: "plain",
    styles: { font: "helvetica", fontSize: 9, cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 }, textColor: dark },
    headStyles: { fontStyle: "bold", fontSize: 7.5, textColor: muted, fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, textColor: muted },
      2: { halign: "right", cellWidth: 16 },
      3: { halign: "right", cellWidth: 30 },
      4: { halign: "right", cellWidth: 32, fontStyle: "bold" },
    },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index >= 2) d.cell.styles.halign = "right";
    },
    didDrawCell: (d) => {
      if (d.section === "body") {
        doc.setDrawColor(241, 245, 249);
        doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      }
    },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  // Totals
  const totals: [string, string, boolean?][] = [["Subtotal", formatRM(invoice.subtotalSen)]];
  if (invoice.discountSen > 0) totals.push(["Discount", `- ${formatRM(invoice.discountSen)}`]);
  if (invoice.taxRateBps > 0) totals.push([`${invoice.taxLabel || "Tax"} (${formatTaxRate(invoice.taxRateBps)})`, formatRM(invoice.taxSen)]);
  if (invoice.deliveryChargeSen > 0) totals.push(["Delivery", formatRM(invoice.deliveryChargeSen)]);
  totals.push(["Total", formatRM(invoice.totalSen), true]);
  totals.push(["Amount paid", formatRM(invoice.paidSen)]);
  totals.push(["Balance due", formatRM(balanceDue(invoice)), true]);

  if (y + totals.length * 6 + 10 > pageH - 20) {
    doc.addPage();
    y = M;
  }
  const labelX = right - 70;
  for (const [label, value, strong] of totals) {
    if (label === "Total") {
      doc.setDrawColor(203, 213, 225);
      doc.line(labelX, y - 4, right, y - 4);
    }
    if (label === "Balance due") {
      doc.setFillColor(241, 245, 249);
      doc.rect(labelX - 2, y - 4.2, 72, 6.4, "F");
    }
    doc.setFont("helvetica", strong ? "bold" : "normal");
    doc.setFontSize(strong ? 10 : 9);
    doc.setTextColor(...(strong ? dark : muted));
    doc.text(pdfText(label), labelX, y);
    doc.setTextColor(...dark);
    doc.text(pdfText(value), right, y, { align: "right" });
    y += 6;
  }
  y += 6;

  // Payment instructions, payments, notes
  const section = (title: string, body: string[]) => {
    const lines = body.flatMap((b) => doc.splitTextToSize(pdfText(b), pageW - M * 2) as string[]);
    if (y + 6 + lines.length * 4 > pageH - 18) {
      doc.addPage();
      y = M;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text(title, M, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    for (const l of lines) {
      doc.text(l, M, y);
      y += 4;
    }
    y += 4;
  };
  if (settings.paymentInstructions) section("PAYMENT INSTRUCTIONS", settings.paymentInstructions.split(/\r?\n/));
  if (payments.length) {
    section(
      "PAYMENTS RECEIVED",
      payments.map((p) => `${formatDate(p.date)}  ${formatRM(p.amountSen)}  ${PAYMENT_METHOD_LABELS[p.method]}${p.reference ? `  (${p.reference})` : ""}`),
    );
  }
  if (invoice.notes) section("NOTES", invoice.notes.split(/\r?\n/));

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Thank you for your business - Generated by KedaiOS", pageW / 2, pageH - 10, { align: "center" });
    if (pages > 1) doc.text(`Page ${i} of ${pages}`, right, pageH - 10, { align: "right" });
  }

  doc.save(`${invoice.number}.pdf`);
}
