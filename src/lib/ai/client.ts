"use client";

import { todayBusinessDate } from "@/lib/domain/dates";
import {
  type EngineInfo,
  type ExtractionSource,
  MAX_AI_TEXT_LENGTH,
  type OrderExtraction,
  type ReceiptExtraction,
  zLlmOrderExtraction,
  zLlmReceiptExtraction,
} from "@/lib/domain/extraction";
import type { Product } from "@/lib/domain/schemas";
import { type AssistantIntent, classifyQuestion, zAssistantIntent } from "@/lib/services/assistant.service";
import { enrichOrderExtraction, extractOrderRuleBased, fromLlmExtraction } from "@/lib/services/order-extraction.service";
import { extractReceiptRuleBased, finaliseReceipt, matchReceiptItems } from "@/lib/services/receipt-extraction.service";

type ApiResult<T> = { ok: true; model: string; data?: T; intent?: T } | { ok: false; reason: string; message?: string };

async function post<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as ApiResult<T>;
  } catch {
    return { ok: false, reason: "network", message: "Could not reach the server" };
  }
}

function fallbackReason(r: { reason: string; message?: string }): string {
  if (r.reason === "not_configured") return "No AI provider configured — using deterministic rules.";
  return `AI provider unavailable (${r.message ?? r.reason}) — using deterministic rules instead.`;
}

function catalogOf(products: Product[]) {
  return products.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, sku: p.sku, aliases: p.aliases, priceSen: p.priceSen }));
}

/** Text → validated, product-matched order extraction. LLM when configured, otherwise (or on failure) rules. */
export async function extractOrder(text: string, source: ExtractionSource, products: Product[], now = new Date()): Promise<{ result: OrderExtraction; engine: EngineInfo }> {
  const input = text.slice(0, MAX_AI_TEXT_LENGTH);
  const catalog = catalogOf(products);
  const started = performance.now();
  const api = await post<unknown>("/api/ai/extract", { mode: "order", text: input, today: todayBusinessDate(now), catalog: catalog.map((c) => c.name) });
  if (api.ok) {
    // Validate again on the client: never trust AI JSON, even from our own server.
    const parsed = zLlmOrderExtraction.safeParse(api.data);
    if (parsed.success) {
      const result = enrichOrderExtraction(fromLlmExtraction(parsed.data, source), catalog);
      return { result, engine: { engine: "llm", model: api.model, fallbackReason: null, durationMs: Math.round(performance.now() - started) } };
    }
  }
  const reason = api.ok ? "AI output failed validation — using deterministic rules instead." : fallbackReason(api);
  const result = enrichOrderExtraction(extractOrderRuleBased(input, { now, source, catalog }), catalog);
  return { result, engine: { engine: "rules", model: null, fallbackReason: reason, durationMs: Math.round(performance.now() - started) } };
}

export async function extractReceipt(text: string, products: Product[]): Promise<{ result: ReceiptExtraction; engine: EngineInfo }> {
  const input = text.slice(0, MAX_AI_TEXT_LENGTH);
  const catalog = catalogOf(products);
  const started = performance.now();
  const api = await post<unknown>("/api/ai/extract", { mode: "receipt", text: input, today: todayBusinessDate(new Date()), catalog: [] });
  if (api.ok) {
    const parsed = zLlmReceiptExtraction.safeParse(api.data);
    if (parsed.success) {
      const base: ReceiptExtraction = {
        ...parsed.data,
        items: parsed.data.items.map((i) => ({ ...i, matched_product_id: null })),
        missing_fields: [],
        warnings: [],
      };
      return {
        result: matchReceiptItems(finaliseReceipt(base), catalog),
        engine: { engine: "llm", model: api.model, fallbackReason: null, durationMs: Math.round(performance.now() - started) },
      };
    }
  }
  const reason = api.ok ? "AI output failed validation — using deterministic rules instead." : fallbackReason(api);
  return {
    result: matchReceiptItems(extractReceiptRuleBased(input), catalog),
    engine: { engine: "rules", model: null, fallbackReason: reason, durationMs: Math.round(performance.now() - started) },
  };
}

export async function classifyAssistantQuestion(question: string): Promise<{ intent: AssistantIntent; engine: EngineInfo }> {
  const started = performance.now();
  const rules = classifyQuestion(question);
  const api = await post<AssistantIntent>("/api/ai/assistant", { question });
  if (api.ok) {
    const parsed = zAssistantIntent.safeParse(api.intent);
    if (parsed.success) {
      return { intent: parsed.data, engine: { engine: "llm", model: api.model, fallbackReason: null, durationMs: Math.round(performance.now() - started) } };
    }
  }
  return { intent: rules, engine: { engine: "rules", model: null, fallbackReason: api.ok ? "Invalid AI output" : fallbackReason(api), durationMs: Math.round(performance.now() - started) } };
}
