import { z } from "zod";
import { MAX_AI_TEXT_LENGTH, zLlmOrderExtraction, zLlmReceiptExtraction } from "@/lib/domain/extraction";
import { orderSystemPrompt, receiptSystemPrompt } from "@/lib/ai/prompts";
import { AiProviderError, completeJson, getAiConfig, rateLimit } from "@/lib/ai/provider";

const zBody = z.object({
  mode: z.enum(["order", "receipt"]),
  text: z.string().trim().min(1).max(MAX_AI_TEXT_LENGTH),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  catalog: z.array(z.string().max(120)).max(300).default([]),
});

const MAX_BODY_BYTES = 40_000;

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return Response.json({ ok: false, reason: "too_large", message: "Request is too large" }, { status: 413 });

  const config = getAiConfig();
  if (!config) return Response.json({ ok: false, reason: "not_configured", message: "No AI provider configured" });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`extract:${ip}`)) return Response.json({ ok: false, reason: "rate_limited", message: "Too many requests, try again in a minute" }, { status: 429 });

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ ok: false, reason: "too_large", message: "Request is too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, reason: "bad_request", message: "Invalid JSON" }, { status: 400 });
  }
  const body = zBody.safeParse(json);
  if (!body.success) return Response.json({ ok: false, reason: "bad_request", message: body.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });

  const started = Date.now();
  try {
    const data =
      body.data.mode === "order"
        ? await completeJson(config, zLlmOrderExtraction, orderSystemPrompt(body.data.today, body.data.catalog), body.data.text)
        : await completeJson(config, zLlmReceiptExtraction, receiptSystemPrompt(), body.data.text);
    return Response.json({ ok: true, model: config.model, durationMs: Date.now() - started, data });
  } catch (e) {
    const message = e instanceof AiProviderError ? e.message : "Unexpected AI error";
    console.error("[ai/extract]", message);
    return Response.json({ ok: false, reason: "provider_error", message });
  }
}
