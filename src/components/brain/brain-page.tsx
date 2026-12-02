"use client";

import { ClipboardPaste, ImageUp, Loader2, MessageSquareText, Mic, MicOff, ReceiptText, ScanLine, Sparkles, Square, Upload, Wand2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { extractOrder, extractReceipt } from "@/lib/ai/client";
import { useAiStatus } from "@/lib/ai/use-ai-status";
import { type EngineInfo, type ExtractionSource, MAX_AI_TEXT_LENGTH, type OrderExtraction, type ReceiptExtraction } from "@/lib/domain/extraction";
import { resizeImageToDataUrl, validateImageFile } from "@/lib/image";
import { ocrStatusLabel, recognizeImage } from "@/lib/ocr";
import { cn } from "@/lib/utils";
import { AssistantChat } from "./assistant-chat";
import { OrderReview } from "./order-review";
import { type InputKind, PipelineVisual, type PipelineStage } from "./pipeline-visual";
import { ReceiptReview } from "./receipt-review";
import { makeSampleReceipt, makeSampleScreenshot, SAMPLE_MESSAGES, SAMPLE_VOICE } from "./samples";
import { useSpeechRecognition } from "./use-speech";

type Tab = InputKind | "ask";
type Result =
  | { kind: "order"; extraction: OrderExtraction; engine: EngineInfo; raw: string }
  | { kind: "receipt"; extraction: ReceiptExtraction; engine: EngineInfo; raw: string; image: string | null };

const TABS: { id: InputKind; label: string; hint: string; icon: typeof Mic }[] = [
  { id: "paste", label: "Paste message", hint: "WhatsApp, SMS, email", icon: ClipboardPaste },
  { id: "screenshot", label: "Upload screenshot", hint: "OCR a chat image", icon: ImageUp },
  { id: "voice", label: "Record voice", hint: "English or BM", icon: Mic },
  { id: "receipt", label: "Upload receipt", hint: "Supplier receipt OCR", icon: ReceiptText },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function BrainPage() {
  const { db, actions } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const ai = useAiStatus();
  const initialTab = (params.get("tab") as Tab | null) ?? (params.get("sample") as Tab | null) ?? "paste";
  const [tab, setTabState] = useState<Tab>(["paste", "screenshot", "voice", "receipt", "ask"].includes(initialTab) ? initialTab : "paste");
  const [stage, setStage] = useState<PipelineStage>("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const setTab = (t: Tab) => {
    setTabState(t);
    setResult(null);
    setStage("idle");
    router.replace(`${pathname}?tab=${t}`, { scroll: false });
  };

  const reset = () => {
    setResult(null);
    setStage("idle");
  };

  const runOrder = useCallback(
    async (text: string, source: ExtractionSource, inputKind: InputKind) => {
      if (!text.trim()) {
        toast.error("There is no text to process yet.");
        return;
      }
      setBusy(true);
      setStage("understand");
      try {
        const started = performance.now();
        const { result: extraction, engine } = await extractOrder(text, source, db.products);
        for (const s of ["extract", "match", "validate"] as const) {
          setStage(s);
          await wait(140);
        }
        setStage("review");
        setResult({ kind: "order", extraction, engine, raw: text });
        actions.logAi({
          source: inputKind === "receipt" ? "receipt" : inputKind,
          mode: "order",
          engine: engine.engine,
          model: engine.model,
          overallConfidence: extraction.overall_confidence,
          status: engine.engine === "rules" && engine.fallbackReason && !engine.fallbackReason.startsWith("No AI") ? "fallback" : "success",
          message: `${extraction.items.length} item(s), ${extraction.items.filter((i) => i.match_status === "unmatched").length} unknown`,
          durationMs: Math.round(performance.now() - started),
          inputPreview: text.slice(0, 200),
        });
      } catch (e) {
        setStage("idle");
        toast.error(e instanceof Error ? e.message : "Extraction failed");
      } finally {
        setBusy(false);
      }
    },
    [db.products, actions],
  );

  const runReceipt = useCallback(
    async (text: string, image: string | null) => {
      if (!text.trim()) {
        toast.error("There is no receipt text to process yet.");
        return;
      }
      setBusy(true);
      setStage("understand");
      try {
        const { result: extraction, engine } = await extractReceipt(text, db.products);
        for (const s of ["extract", "match", "validate"] as const) {
          setStage(s);
          await wait(140);
        }
        setStage("review");
        setResult({ kind: "receipt", extraction, engine, raw: text, image });
        actions.logAi({
          source: "receipt",
          mode: "receipt",
          engine: engine.engine,
          model: engine.model,
          overallConfidence: extraction.overall_confidence,
          status: "success",
          message: `${extraction.items.length} line(s), total ${extraction.total_amount ?? "?"}`,
          durationMs: engine.durationMs,
          inputPreview: text.slice(0, 200),
        });
      } catch (e) {
        setStage("idle");
        toast.error(e instanceof Error ? e.message : "Extraction failed");
      } finally {
        setBusy(false);
      }
    },
    [db.products, actions],
  );

  const activeInput: InputKind = tab === "ask" ? "paste" : tab;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Business Brain"
        description="Turn messy messages, screenshots, voice notes and receipts into orders and expenses. You approve every change."
        eyebrow={
          ai === undefined ? null : ai?.ai.configured ? (
            <Badge tone="brand">
              <Sparkles /> LLM connected · {ai.ai.model}
            </Badge>
          ) : (
            <Badge tone="dark">Rule-based (Demo) engine · no AI key configured</Badge>
          )
        }
        actions={
          <div className="inline-flex rounded-xl border border-border bg-white p-1 shadow-xs">
            <button onClick={() => setTab("paste")} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", tab !== "ask" ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              Capture
            </button>
            <button onClick={() => setTab("ask")} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium", tab === "ask" ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
              <MessageSquareText className="size-4" /> Ask KedaiOS
            </button>
          </div>
        }
      />

      {tab === "ask" ? (
        <AssistantChat />
      ) : (
        <>
          <PipelineVisual active={activeInput} stage={stage} />

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="tablist" aria-label="Input method">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "group flex items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-card transition-all",
                  tab === t.id ? "border-brand-400 ring-3 ring-brand-100" : "border-border hover:border-brand-200",
                )}
              >
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors", tab === t.id ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600")}>
                  <t.icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{t.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t.hint}</span>
                </span>
              </button>
            ))}
          </div>

          {result ? (
            result.kind === "order" ? (
              <OrderReview key={result.raw} extraction={result.extraction} engine={result.engine} rawText={result.raw} onReset={reset} />
            ) : (
              <ReceiptReview key={result.raw} extraction={result.extraction} engine={result.engine} rawText={result.raw} receiptImage={result.image} onReset={reset} />
            )
          ) : (
            <div key={tab}>
              {tab === "paste" ? <PasteInput busy={busy} autoSample={params.get("sample") === "paste"} onSubmit={(t) => runOrder(t, "paste", "paste")} /> : null}
              {tab === "screenshot" ? <ImageOcrInput kind="screenshot" busy={busy} setStage={setStage} onSubmit={(t) => runOrder(t, "whatsapp_screenshot", "screenshot")} /> : null}
              {tab === "voice" ? <VoiceInput busy={busy} setStage={setStage} onSubmit={(t) => runOrder(t, "voice", "voice")} /> : null}
              {tab === "receipt" ? <ImageOcrInput kind="receipt" busy={busy} setStage={setStage} onSubmit={(t, img) => runReceipt(t, img)} /> : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SubmitBar({ busy, disabled, onClick, label, hint }: { busy: boolean; disabled: boolean; onClick: () => void; label: string; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">{hint}</p>
      <Button onClick={onClick} disabled={disabled || busy} size="lg">
        {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} {busy ? "Thinking…" : label}
      </Button>
    </div>
  );
}

function PasteInput({ busy, onSubmit, autoSample }: { busy: boolean; onSubmit: (t: string) => void; autoSample: boolean }) {
  const [text, setText] = useState(autoSample ? SAMPLE_MESSAGES[0].text : "");
  return (
    <Card>
      <CardHeader title="Paste a customer message" description="Copy a WhatsApp or SMS order and paste it here. English, Bahasa Melayu and mixed are supported." icon={<ClipboardPaste />} />
      <CardContent className="space-y-4">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_AI_TEXT_LENGTH}
          className="min-h-40 font-mono text-[13px]"
          placeholder={'e.g. "Hi, I want to order 3 nasi lemak ayam and 2 teh ais for tomorrow. Deliver to Kajang."'}
          aria-label="Customer message"
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Samples:</span>
          {SAMPLE_MESSAGES.map((s) => (
            <button key={s.label} onClick={() => setText(s.text)} className="rounded-full border border-border bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700">
              {s.label}
            </button>
          ))}
        </div>
        <SubmitBar busy={busy} disabled={!text.trim()} onClick={() => onSubmit(text)} label="Extract order" hint={`${text.length}/${MAX_AI_TEXT_LENGTH} characters`} />
      </CardContent>
    </Card>
  );
}

function ImageOcrInput({
  kind,
  busy,
  setStage,
  onSubmit,
}: {
  kind: "screenshot" | "receipt";
  busy: boolean;
  setStage: (s: PipelineStage) => void;
  onSubmit: (text: string, image: string | null) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [stored, setStored] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [ocr, setOcr] = useState<{ status: string; progress: number } | null>(null);
  const [ocrMeta, setOcrMeta] = useState<{ confidence: number; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const handle = async (file: File) => {
    const invalid = validateImageFile(file);
    if (invalid) {
      setError(invalid);
      toast.error(invalid);
      return;
    }
    setError(null);
    setText("");
    setOcrMeta(null);
    setPreview(URL.createObjectURL(file));
    setStage("read");
    setOcr({ status: "loading tesseract core", progress: 0 });
    try {
      if (kind === "receipt") setStored(await resizeImageToDataUrl(file, 1000, 0.7));
      const r = await recognizeImage(file, (p) => setOcr(p));
      setText(r.text);
      setOcrMeta({ confidence: r.confidence, ms: r.durationMs });
      if (!r.text.trim()) setError("No text was found in this image. Try a clearer image or type the text below.");
    } catch (e) {
      setError(`OCR failed: ${e instanceof Error ? e.message : "unknown error"}. The OCR engine downloads language data on first use — check your connection, or type the text below.`);
    } finally {
      setOcr(null);
      setStage("idle");
    }
  };

  const title = kind === "screenshot" ? "Upload a chat screenshot" : "Upload a supplier receipt";
  return (
    <Card>
      <CardHeader
        title={title}
        description={kind === "screenshot" ? "PNG or JPG up to 8 MB. Text is read in your browser with Tesseract OCR — the image is not uploaded." : "PNG or JPG up to 8 MB. Read in your browser; you choose whether to save it as an expense or a stock purchase."}
        icon={kind === "screenshot" ? <ImageUp /> : <ReceiptText />}
        action={
          <Button
            variant="secondary"
            size="sm"
            disabled={Boolean(ocr) || busy}
            onClick={async () => handle(kind === "screenshot" ? await makeSampleScreenshot() : await makeSampleReceipt())}
          >
            <Sparkles /> Use sample {kind}
          </Button>
        }
      />
      <CardContent className="grid gap-5 lg:grid-cols-2">
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            aria-label={`Choose ${kind} image`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handle(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handle(f);
            }}
            className={cn(
              "flex min-h-72 w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed p-4 text-center transition-colors",
              dragging ? "border-brand-400 bg-brand-50" : "border-border bg-slate-50 hover:border-brand-300",
            )}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Uploaded preview" className="max-h-80 w-auto rounded-lg object-contain shadow-sm" />
            ) : (
              <>
                <Upload className="size-6 text-slate-400" />
                <span className="text-sm font-medium text-slate-700">Click to upload or drag an image here</span>
                <span className="text-xs text-muted-foreground">PNG, JPG · max 8 MB</span>
              </>
            )}
          </button>
          {preview ? (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => fileRef.current?.click()} disabled={Boolean(ocr)}>
              <ImageUp /> Choose another image
            </Button>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Extracted text</p>
            {ocrMeta ? <Badge tone={ocrMeta.confidence >= 0.75 ? "success" : "warning"}>OCR {Math.round(ocrMeta.confidence * 100)}% · {(ocrMeta.ms / 1000).toFixed(1)}s</Badge> : null}
          </div>
          {ocr ? (
            <div className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-white p-6">
              <ScanLine className="size-6 animate-pulse text-brand-600" />
              <p className="text-sm font-medium text-slate-700">{ocrStatusLabel(ocr.status)}…</p>
              <Progress value={ocr.progress * 100} className="max-w-xs" />
            </div>
          ) : (
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-h-60 flex-1 font-mono text-[12px]"
              placeholder={preview ? "No text yet. You can type it here." : "Upload an image to read its text. You can edit the text before processing."}
              aria-label="Extracted text"
              maxLength={MAX_AI_TEXT_LENGTH}
            />
          )}
          {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
          <SubmitBar
            busy={busy}
            disabled={!text.trim() || Boolean(ocr)}
            onClick={() => onSubmit(text, stored)}
            label={kind === "screenshot" ? "Extract order" : "Extract receipt"}
            hint="Check the text first — OCR mistakes are easiest to fix here."
          />
        </div>
      </CardContent>
    </Card>
  );
}

function VoiceInput({ busy, setStage, onSubmit }: { busy: boolean; setStage: (s: PipelineStage) => void; onSubmit: (t: string) => void }) {
  const speech = useSpeechRecognition();
  const [lang, setLang] = useState("en-MY");
  const { listening, setFinalText } = speech;

  useEffect(() => {
    setStage(listening ? "listen" : "idle");
  }, [listening, setStage]);

  const transcript = speech.finalText;
  return (
    <Card>
      <CardHeader
        title="Record a voice instruction"
        description='Say something like "Customer Ahmad ordered five burgers and three Coca-Cola." Transcription uses your browser&apos;s speech recognition.'
        icon={<Mic />}
        action={
          <Button variant="secondary" size="sm" onClick={() => setFinalText(SAMPLE_VOICE)} disabled={listening}>
            <Sparkles /> Use sample transcript
          </Button>
        }
      />
      <CardContent className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <div className="flex flex-col items-center gap-4 rounded-xl bg-slate-50 p-6 text-center">
          {speech.supported ? (
            <>
              <button
                type="button"
                onClick={() => (listening ? speech.stop() : speech.start(lang))}
                className={cn(
                  "flex size-20 items-center justify-center rounded-full text-white shadow-lg transition-colors",
                  listening ? "animate-pulse-ring bg-red-500 hover:bg-red-600" : "bg-brand-600 hover:bg-brand-700",
                )}
                aria-label={listening ? "Stop recording" : "Start recording"}
              >
                {listening ? <Square className="size-7 fill-current" /> : <Mic className="size-8" />}
              </button>
              <div>
                <p className="text-sm font-medium text-slate-900">{listening ? "Listening… tap to stop" : "Tap to start recording"}</p>
                {listening ? (
                  <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-red-600">
                    <span className="size-2 animate-pulse rounded-full bg-red-500" /> Recording
                  </p>
                ) : null}
              </div>
              <Select value={lang} onChange={(e) => setLang(e.target.value)} disabled={listening} aria-label="Speech language" className="max-w-52">
                <option value="en-MY">English (Malaysia)</option>
                <option value="ms-MY">Bahasa Melayu</option>
                <option value="en-US">English (US)</option>
              </Select>
            </>
          ) : (
            <div className="space-y-2">
              <MicOff className="mx-auto size-8 text-slate-400" />
              <p className="text-sm font-medium text-slate-800">Speech recognition isn&apos;t available in this browser</p>
              <p className="text-xs text-slate-600">Use Chrome, Edge or Safari for live transcription. You can still type or paste the transcript of a voice note.</p>
            </div>
          )}
          {speech.error ? (
            <p className="text-xs text-red-600" role="alert">
              {speech.error}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Transcript (editable)</p>
          <Textarea
            value={transcript + (speech.interim ? ` ${speech.interim}` : "")}
            onChange={(e) => setFinalText(e.target.value)}
            readOnly={listening}
            className="min-h-44 flex-1"
            placeholder="Your words appear here as you speak. You can correct them before processing."
            aria-label="Transcript"
          />
          <p className="text-[11px] text-muted-foreground">KedaiOS does not transcribe uploaded audio files. Only live speech recognised by your browser, or text you type, is processed.</p>
          <SubmitBar busy={busy} disabled={!transcript.trim() || listening} onClick={() => onSubmit(transcript)} label="Extract order" />
        </div>
      </CardContent>
    </Card>
  );
}
