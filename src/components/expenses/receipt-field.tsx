"use client";

import { ImagePlus, ScanText, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { readableError } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { extractReceipt } from "@/lib/ai/client";
import type { EngineInfo, ReceiptExtraction } from "@/lib/domain/extraction";
import { resizeImageToDataUrl, validateImageFile } from "@/lib/image";
import { ocrStatusLabel, recognizeImage } from "@/lib/ocr";

/** Must match MAX_RECEIPT_DATA_URL in expense.service. */
export const MAX_RECEIPT_CHARS = 1_500_000;

export interface ScanResult {
  result: ReceiptExtraction;
  engine: EngineInfo;
  ocrConfidence: number;
}

/** Receipt image picker (stored resized) with optional client-side OCR + receipt extraction. */
export function ReceiptField({
  value,
  onChange,
  onScanned,
  label = "Receipt image",
}: {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  /** When provided, a "Scan receipt with OCR" button is shown. */
  onScanned?: (scan: ScanResult) => void;
  label?: string;
}) {
  const { db } = useStore();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [ocr, setOcr] = useState<{ status: string; progress: number } | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    const err = validateImageFile(f);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await resizeImageToDataUrl(f, 1000, 0.7);
      if (dataUrl.length > MAX_RECEIPT_CHARS) throw new Error("Receipt image is too large even after resizing. Try a smaller photo.");
      onChange(dataUrl);
      setFile(f);
    } catch (e) {
      toast.error(readableError(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function scan() {
    const source = file ?? value;
    if (!source || !onScanned) return;
    setOcr({ status: "Starting OCR", progress: 0 });
    try {
      const text = await recognizeImage(source, (p) => setOcr({ status: ocrStatusLabel(p.status), progress: p.progress }));
      if (!text.text.trim()) throw new Error("No text could be read from this image. Try a sharper, well-lit photo.");
      setOcr({ status: "Extracting receipt details", progress: 1 });
      const { result, engine } = await extractReceipt(text.text, db.products.filter((p) => !p.archived));
      onScanned({ result, engine, ocrConfidence: text.confidence });
    } catch (e) {
      toast.error(`OCR failed: ${readableError(e)}`);
    } finally {
      setOcr(null);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      <input ref={fileRef} id={inputId} type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Receipt preview" className="h-20 w-16 rounded-lg border border-border object-cover" />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={busy || !!ocr}>
            <ImagePlus /> {busy ? "Processing…" : value ? "Replace image" : "Upload receipt"}
          </Button>
          {value ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(null);
                setFile(null);
              }}
              disabled={!!ocr}
            >
              <Trash2 /> Remove
            </Button>
          ) : null}
          {onScanned && value ? (
            <Button variant="outline" size="sm" onClick={() => void scan()} disabled={busy || !!ocr}>
              <ScanText /> {ocr ? "Scanning…" : "Scan receipt with OCR"}
            </Button>
          ) : null}
        </div>
      </div>
      {ocr ? (
        <div className="space-y-1" aria-live="polite">
          <Progress value={ocr.progress * 100} />
          <p className="text-xs text-muted-foreground">
            {ocr.status} · {Math.round(ocr.progress * 100)}% (runs in your browser; first scan downloads the OCR engine)
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">PNG or JPG. Resized to 1000 px and stored with the expense.</p>
      )}
    </div>
  );
}
