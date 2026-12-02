"use client";

/**
 * Client-side OCR with Tesseract.js. Runs in a Web Worker; the WASM core and English language data are fetched
 * from the Tesseract CDN on first use (requires internet once, then cached by the browser).
 */
export interface OcrProgress {
  status: string;
  /** 0..1 */
  progress: number;
}

export interface OcrResult {
  text: string;
  /** Tesseract mean confidence, 0..1 */
  confidence: number;
  durationMs: number;
}

export async function recognizeImage(image: File | Blob | string, onProgress?: (p: OcrProgress) => void): Promise<OcrResult> {
  const started = performance.now();
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => onProgress?.({ status: m.status, progress: m.progress ?? 0 }),
  });
  try {
    const { data } = await worker.recognize(image);
    const text = (data.text ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text, confidence: Math.max(0, Math.min(1, (data.confidence ?? 0) / 100)), durationMs: Math.round(performance.now() - started) };
  } finally {
    await worker.terminate();
  }
}

export function ocrStatusLabel(status: string): string {
  if (status.includes("loading tesseract core")) return "Loading OCR engine";
  if (status.includes("loading language")) return "Loading language data";
  if (status.includes("initializ")) return "Starting OCR";
  if (status.includes("recognizing")) return "Reading text";
  return status.charAt(0).toUpperCase() + status.slice(1);
}
