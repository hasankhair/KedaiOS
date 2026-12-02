"use client";

import { Bot, Calculator, Loader2, Send, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useStore } from "@/components/providers/store-provider";
import { CHART_COLORS, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { EngineBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { classifyAssistantQuestion } from "@/lib/ai/client";
import type { EngineInfo } from "@/lib/domain/extraction";
import { answerQuestion, EXAMPLE_QUESTIONS, type AssistantAnswer } from "@/lib/services/assistant.service";

interface Message {
  id: number;
  question: string;
  answer?: AssistantAnswer;
  engine?: EngineInfo;
}

/**
 * Ask KedaiOS. The question is classified (rules or LLM); the answer and every figure are computed by
 * assistant.service from the stored records.
 */
export function AssistantChat() {
  const { db, actions } = useStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    const id = nextId.current++;
    setMessages((m) => [...m, { id, question }]);
    const { intent, engine } = await classifyAssistantQuestion(question);
    const answer = answerQuestion(db, intent, new Date());
    setMessages((m) => m.map((x) => (x.id === id ? { ...x, answer, engine } : x)));
    actions.logAi({
      source: "assistant",
      mode: "assistant",
      engine: engine.engine,
      model: engine.model,
      overallConfidence: null,
      status: engine.fallbackReason && engine.engine === "rules" ? "fallback" : "success",
      message: `${intent.intent}/${intent.period ?? "default"}`,
      durationMs: engine.durationMs,
      inputPreview: question.slice(0, 200),
    });
    setBusy(false);
  };

  return (
    <Card>
      <CardHeader
        title="Ask KedaiOS"
        icon={<Bot />}
        description="Questions about your business, answered from your own records. Figures are calculated by the app, never by AI."
      />
      <CardContent className="space-y-4">
        <div className="max-h-[560px] min-h-60 space-y-4 overflow-y-auto rounded-xl bg-slate-50 p-4">
          {messages.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-slate-600">Try one of these questions:</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button key={q} onClick={() => ask(q)} className="rounded-full border border-border bg-white px-3 py-1.5 text-xs text-slate-700 shadow-xs hover:border-brand-300 hover:text-brand-700">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="space-y-2">
                <div className="flex justify-end gap-2">
                  <p className="max-w-[80%] rounded-2xl rounded-tr-sm bg-navy-900 px-3.5 py-2 text-sm text-white">{m.question}</p>
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
                    <User className="size-3.5" />
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                    <Bot className="size-3.5" />
                  </span>
                  <div className="min-w-0 max-w-[90%] flex-1 rounded-2xl rounded-tl-sm border border-border bg-white px-4 py-3">
                    {m.answer ? <AnswerView answer={m.answer} engine={m.engine!} onAsk={ask} /> : <Loader2 className="size-4 animate-spin text-slate-400" />}
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Berapa untung bulan ini? / What did I spend this month?" aria-label="Your question" maxLength={500} />
          <Button type="submit" disabled={!text.trim() || busy} aria-label="Ask">
            {busy ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function AnswerView({ answer, engine, onAsk }: { answer: AssistantAnswer; engine: EngineInfo; onAsk: (q: string) => void }) {
  const isHelp = answer.intent === "unknown";
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-800">{answer.text}</p>
      {isHelp ? (
        <div className="flex flex-wrap gap-1.5">
          {answer.figures.map((f) => (
            <button key={f.label} onClick={() => onAsk(f.label)} className="rounded-full border border-border px-2.5 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700">
              {f.label}
            </button>
          ))}
        </div>
      ) : answer.figures.length ? (
        <dl className="grid gap-x-4 gap-y-1.5 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
          {answer.figures.map((f) => (
            <div key={f.label} className="flex justify-between gap-3">
              <dt className="truncate text-slate-500">{f.label}</dt>
              <dd className="tabular shrink-0 font-medium text-slate-900">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {answer.chart ? (
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            {answer.chart.kind === "line" ? (
              <LineChart data={answer.chart.data} margin={{ left: -8, right: 8, top: 6 }}>
                <CartesianGrid vertical={false} stroke="#eef0f5" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} minTickGap={12} />
                <YAxis tickFormatter={answer.chart.format === "rm" ? rmTick : undefined} tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} width={54} />
                <Tooltip content={<ChartTooltip format={answer.chart.format} />} />
                <Line dataKey="value" name="Value" stroke={CHART_COLORS.brand} strokeWidth={2} dot={false} />
              </LineChart>
            ) : (
              <BarChart data={answer.chart.data} margin={{ left: -8, right: 8, top: 6 }}>
                <CartesianGrid vertical={false} stroke="#eef0f5" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
                <YAxis tickFormatter={answer.chart.format === "rm" ? rmTick : undefined} tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} width={54} />
                <Tooltip content={<ChartTooltip format={answer.chart.format} />} cursor={{ fill: "#f5f3ff" }} />
                <Bar dataKey="value" name="Value" fill={CHART_COLORS.brand} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      ) : null}
      {answer.notes.map((n) => (
        <p key={n} className="text-xs text-amber-700">
          {n}
        </p>
      ))}
      {!isHelp ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Calculator className="size-3" /> Calculated from your records · {answer.rangeLabel}
          </span>
          <span>· Question understood by</span>
          <EngineBadge engine={engine.engine} model={engine.model} />
        </div>
      ) : null}
    </div>
  );
}
