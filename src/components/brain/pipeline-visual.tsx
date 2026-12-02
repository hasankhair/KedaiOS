"use client";

import { Boxes, Brain, Calculator, ClipboardPaste, Ear, Eye, FileCheck2, FileText, ImageIcon, Link2, Lightbulb, Mic, ReceiptText, ScanSearch, ShieldCheck, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

export type PipelineStage = "idle" | "read" | "listen" | "understand" | "extract" | "match" | "validate" | "review" | "done";
export type InputKind = "paste" | "screenshot" | "voice" | "receipt";

const ORDER: PipelineStage[] = ["read", "listen", "understand", "extract", "match", "validate", "review", "done"];

const INPUTS: { kind: InputKind; label: string; icon: typeof Eye }[] = [
  { kind: "screenshot", label: "Customer screenshot", icon: ImageIcon },
  { kind: "voice", label: "Voice message", icon: Mic },
  { kind: "paste", label: "WhatsApp text", icon: ClipboardPaste },
  { kind: "receipt", label: "Supplier receipt", icon: ReceiptText },
];

const STEPS: { stage: PipelineStage; label: string; icon: typeof Eye; tech: string }[] = [
  { stage: "read", label: "Read", icon: Eye, tech: "Tesseract OCR" },
  { stage: "listen", label: "Listen", icon: Ear, tech: "Web Speech" },
  { stage: "understand", label: "Understand", icon: Brain, tech: "LLM / rules" },
  { stage: "extract", label: "Extract", icon: ScanSearch, tech: "Zod schema" },
  { stage: "match", label: "Match", icon: Link2, tech: "Inventory" },
  { stage: "validate", label: "Validate", icon: ShieldCheck, tech: "Duplicates · stock" },
];

const ACTIONS = [
  { label: "Create order", icon: ShoppingBag },
  { label: "Update stock after approval", icon: Boxes },
  { label: "Generate invoice", icon: FileText },
  { label: "Track expenses", icon: FileCheck2 },
  { label: "Calculate profit", icon: Calculator },
  { label: "Business insights", icon: Lightbulb },
];

/** Visualises the Frankenstein pipeline: inputs → AI processing → business actions. */
export function PipelineVisual({ active, stage }: { active: InputKind; stage: PipelineStage }) {
  const reached = (s: PipelineStage) => stage !== "idle" && ORDER.indexOf(stage) >= ORDER.indexOf(s);
  const skipped = (s: PipelineStage) => (s === "read" && (active === "paste" || active === "voice")) || (s === "listen" && active !== "voice");
  const finished = stage === "review" || stage === "done";

  return (
    <div className="overflow-hidden rounded-2xl border border-navy-700 bg-navy-900 text-slate-200">
      <div className="grid gap-px bg-white/5 lg:grid-cols-[1fr_2fr_1fr]">
        <Column title="Inputs">
          <ul className="space-y-1.5">
            {INPUTS.map((i) => (
              <li
                key={i.kind}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors",
                  i.kind === active ? "bg-brand-500/20 text-white ring-1 ring-brand-400/40" : "text-slate-400",
                )}
              >
                <i.icon className="size-3.5" /> {i.label}
              </li>
            ))}
          </ul>
        </Column>
        <Column title="AI processing">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {STEPS.map((s, idx) => {
              const isSkipped = skipped(s.stage);
              const done = !isSkipped && reached(s.stage) && (stage !== s.stage || finished);
              const current = !isSkipped && stage === s.stage;
              return (
                <div key={s.stage} className="relative flex flex-col items-center text-center">
                  {idx > 0 ? <span className="absolute right-1/2 top-4 hidden h-px w-full -translate-y-1/2 bg-white/10 sm:block" aria-hidden /> : null}
                  <span
                    className={cn(
                      "relative z-10 flex size-8 items-center justify-center rounded-full border transition-all",
                      isSkipped && "border-white/5 bg-navy-900 text-slate-600",
                      !isSkipped && !done && !current && "border-white/10 bg-navy-800 text-slate-400",
                      current && "border-brand-300 bg-brand-500 text-white shadow-[0_0_0_4px_rgba(139,92,246,0.25)]",
                      done && "border-emerald-400/50 bg-emerald-500/20 text-emerald-300",
                    )}
                  >
                    <s.icon className={cn("size-3.5", current && "animate-pulse")} />
                  </span>
                  <span className={cn("mt-1.5 text-[11px] font-medium", isSkipped ? "text-slate-600" : "text-slate-200")}>{s.label}</span>
                  <span className="text-[10px] text-slate-500">{isSkipped ? "not needed" : s.tech}</span>
                </div>
              );
            })}
          </div>
        </Column>
        <Column title="Business actions">
          <ul className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
            {ACTIONS.map((a, i) => (
              <li key={a.label} className={cn("flex items-center gap-2 text-xs transition-colors", finished && i < 3 ? "text-white" : "text-slate-400")}>
                <a.icon className={cn("size-3.5", finished && i < 3 ? "text-brand-300" : "")} /> {a.label}
              </li>
            ))}
          </ul>
        </Column>
      </div>
      <p className="border-t border-white/5 px-4 py-2 text-[11px] text-slate-400">
        Nothing changes in your business until you approve it. OCR and AI only prepare a draft.
      </p>
    </div>
  );
}

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-navy-900 p-4">
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</p>
      {children}
    </div>
  );
}
