"use client";

import { Bot, CheckCircle2, Cpu, WifiOff } from "lucide-react";
import { useStore } from "@/components/providers/store-provider";
import { ConfidenceBadge, EngineBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { useAiStatus } from "@/lib/ai/use-ai-status";
import { formatDateTime } from "@/lib/domain/dates";
import type { AiProcessingLog } from "@/lib/domain/schemas";
import { SettingsSection } from "./settings-kit";

const SOURCE_LABELS: Record<AiProcessingLog["source"], string> = {
  paste: "Pasted text",
  screenshot: "Screenshot",
  voice: "Voice note",
  receipt: "Receipt",
  assistant: "Ask KedaiOS",
};

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-slate-900">{value}</dd>
    </div>
  );
}

export function AiStatusSection() {
  const { db } = useStore();
  const status = useAiStatus();
  const logs = [...db.aiLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);

  return (
    <SettingsSection
      id="ai"
      title="AI provider"
      icon={<Bot />}
      description="Reported by the server. API keys are never sent to the browser."
      action={
        status === undefined ? null : status?.ai.configured ? (
          <Badge tone="success">
            <CheckCircle2 /> LLM connected
          </Badge>
        ) : (
          <Badge tone="dark">
            <Cpu /> Rule-based (Demo)
          </Badge>
        )
      }
    >
      {status === undefined ? (
        <div className="space-y-2">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : status === null ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
          <WifiOff className="mt-0.5 size-4 shrink-0" />
          <p>Could not reach the status endpoint (/api/ai/status). Extraction will fall back to the rule-based engine.</p>
        </div>
      ) : status.ai.configured ? (
        <dl className="divide-y divide-border rounded-xl border border-border px-4">
          <Row label="Provider" value={status.ai.provider} />
          <Row label="Model" value={<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{status.ai.model}</code>} />
          <Row label="Endpoint host" value={status.ai.baseUrl} />
          <Row label="API key" value={<span className="text-muted-foreground">Stored on the server only</span>} />
        </dl>
      ) : (
        <div className="space-y-3 text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-50 p-3.5">
            <Cpu className="mt-0.5 size-4 shrink-0 text-slate-500" />
            <div>
              <p className="font-medium text-slate-900">Rule-based (Demo) extraction is active</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Orders and receipts are read with deterministic rules that run offline. Results are labelled &quot;Rule-based (Demo)&quot;, and you approve every draft before anything changes.
              </p>
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-700">To use an LLM, set these server environment variables and restart the server:</p>
            <pre className="mt-1.5 overflow-x-auto rounded-xl bg-navy-900 p-3 text-xs leading-relaxed text-slate-100">
              {`AI_API_KEY=your-key
AI_BASE_URL=https://api.openai.com/v1   # any OpenAI-compatible endpoint
AI_MODEL=gpt-4o-mini`}
            </pre>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Do not prefix them with NEXT_PUBLIC_. Any OpenAI-compatible endpoint works (OpenAI, OpenRouter, Groq, a local Ollama or LM Studio server, etc.).
            </p>
          </div>
        </div>
      )}

      <div className="mt-5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent processing ({logs.length ? `last ${logs.length}` : "none"})</p>
        {logs.length ? (
          <div className="overflow-hidden rounded-xl border border-border">
            <Table>
              <THead>
                <tr>
                  <TH>Time</TH>
                  <TH>Source</TH>
                  <TH>Engine</TH>
                  <TH>Confidence</TH>
                  <TH className="text-right">Duration</TH>
                  <TH>Result</TH>
                </tr>
              </THead>
              <tbody>
                {logs.map((l) => (
                  <TR key={l.id}>
                    <TD className="whitespace-nowrap text-xs">{formatDateTime(l.createdAt)}</TD>
                    <TD className="whitespace-nowrap text-xs">{SOURCE_LABELS[l.source]}</TD>
                    <TD>
                      <EngineBadge engine={l.engine} model={l.model} />
                    </TD>
                    <TD>{l.overallConfidence === null ? <span className="text-muted-foreground">—</span> : <ConfidenceBadge value={l.overallConfidence} label="" />}</TD>
                    <TD className="tabular whitespace-nowrap text-right text-xs">{l.durationMs < 1000 ? `${Math.round(l.durationMs)} ms` : `${(l.durationMs / 1000).toFixed(1)} s`}</TD>
                    <TD className="min-w-48 text-xs">
                      <span className="flex items-start gap-1.5">
                        <Badge tone={l.status === "success" ? "success" : l.status === "fallback" ? "warning" : "danger"}>{l.status}</Badge>
                        <span className="text-slate-600">{l.message}</span>
                      </span>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
        ) : (
          <EmptyState icon={<Bot />} title="No AI processing yet" description="Captures from the AI Business Brain will be logged here." className="rounded-xl border border-dashed border-border py-8" />
        )}
      </div>
    </SettingsSection>
  );
}
