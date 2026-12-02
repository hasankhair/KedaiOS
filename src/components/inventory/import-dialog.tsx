"use client";

import { Download, FileUp, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useStore } from "@/components/providers/store-provider";
import { runAction } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { downloadFile, parseCsvRecords } from "@/lib/csv";
import { formatRM } from "@/lib/domain/money";
import { PRODUCT_CSV_COLUMNS, previewProductImport, type ProductImportRow } from "@/lib/services/catalog.service";
import { cn } from "@/lib/utils";
import { productCsvTemplate } from "./product-csv";

const MAX_CSV_BYTES = 1024 * 1024;

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <ImportBody onDone={() => onOpenChange(false)} /> : null}</Dialog>;
}

function ImportBody({ onDone }: { onDone: () => void }) {
  const { db, actions } = useStore();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ProductImportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    setRows(null);
    setError(null);
    if (!file) return;
    setFileName(file.name);
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") return setError("Please choose a .csv file.");
    if (file.size > MAX_CSV_BYTES) return setError(`File is too large (${(file.size / 1024).toFixed(0)} KB). Maximum is 1 MB.`);
    try {
      const records = parseCsvRecords(await file.text());
      if (!records.length) return setError("No product rows found. The first row must be the column headers.");
      if (!("sku" in records[0])) return setError(`Missing “sku” column. Expected headers: ${PRODUCT_CSV_COLUMNS.join(", ")}.`);
      setRows(previewProductImport(db, records));
    } catch {
      setError("Could not read this file. Save it as CSV (UTF-8) and try again.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const errorCount = rows?.filter((r) => r.errors.length).length ?? 0;
  const creates = rows?.filter((r) => r.action === "create").length ?? 0;
  const updates = rows?.filter((r) => r.action === "update").length ?? 0;

  function importNow() {
    if (!rows || errorCount) return;
    const r = runAction(() => actions.applyProductImport(rows), (res) => `Imported: ${res.created} added, ${res.updated} updated`);
    if (r) onDone();
  }

  return (
    <DialogContent
      size="xl"
      title="Import products from CSV"
      description="Existing products are matched by SKU and updated. New SKUs are added. Nothing is saved until you click Import."
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => downloadFile("kedaios-products-template.csv", productCsvTemplate())}>
            <Download /> Download template
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button onClick={importNow} disabled={!rows || rows.length === 0 || errorCount > 0}>
            {rows ? `Import ${rows.length} row(s)` : "Import"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label
          htmlFor={inputId}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-slate-50/60 px-4 py-6 text-center hover:bg-slate-50 focus-within:ring-3 focus-within:ring-brand-100"
        >
          <FileUp className="size-5 text-brand-600" aria-hidden />
          <span className="text-sm font-medium text-slate-900">{fileName ?? "Choose a CSV file"}</span>
          <span className="text-xs text-muted-foreground">
            Max 1 MB. Columns: {PRODUCT_CSV_COLUMNS.join(", ")}. Separate aliases with “|”. Blank cost = unknown.
          </span>
          <input ref={fileRef} id={inputId} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>

        {error ? (
          <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <TriangleAlert className="size-4" /> {error}
          </p>
        ) : null}

        {rows ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="success">{creates} new</Badge>
              <Badge tone="info">{updates} update</Badge>
              {errorCount ? <Badge tone="danger">{errorCount} with errors — fix the file and choose it again</Badge> : <Badge tone="neutral">No errors</Badge>}
              <span className="text-muted-foreground">A stock value in the file sets the stock level (recorded as an adjustment).</span>
            </div>
            <div className="rounded-xl border border-border">
              <Table>
                <THead>
                  <tr>
                    <TH>Line</TH>
                    <TH>Action</TH>
                    <TH>SKU</TH>
                    <TH>Name</TH>
                    <TH className="text-right">Cost</TH>
                    <TH className="text-right">Price</TH>
                    <TH className="text-right">Stock</TH>
                    <TH>Issues</TH>
                  </tr>
                </THead>
                <tbody>
                  {rows.map((r) => (
                    <TR key={r.line} className={cn(r.errors.length && "bg-red-50/60")}>
                      <TD className="tabular text-xs text-muted-foreground">{r.line}</TD>
                      <TD>
                        <Badge tone={r.action === "create" ? "success" : "info"}>{r.action === "create" ? "Create" : "Update"}</Badge>
                      </TD>
                      <TD className="font-mono text-xs">{r.sku || "—"}</TD>
                      <TD>{r.name || "—"}</TD>
                      <TD className="tabular text-right">{r.costSen === null ? <Badge tone="warning">No cost</Badge> : formatRM(r.costSen)}</TD>
                      <TD className="tabular text-right">{formatRM(r.priceSen)}</TD>
                      <TD className="tabular text-right">{r.stock ?? "—"}</TD>
                      <TD className="text-xs text-red-700">{r.errors.join("; ")}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        ) : null}
      </div>
    </DialogContent>
  );
}
