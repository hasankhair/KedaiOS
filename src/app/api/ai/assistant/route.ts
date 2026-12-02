import { z } from "zod";
import { assistantSystemPrompt } from "@/lib/ai/prompts";
import { AiProviderError, completeJson, getAiConfig, rateLimit } from "@/lib/ai/provider";
import { ASSISTANT_INTENTS, ASSISTANT_PERIODS, zAssistantIntent } from "@/lib/services/assistant.service";

const zBody = z.object({ question: z.string().trim().min(1).max(500) });

/** Classifies a question into {intent, period}. It never returns figures: the client computes answers from data. */
export async function POST(request: Request) {
  const config = getAiConfig();
  if (!config) return Response.json({ ok: false, reason: "not_configured" });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`assistant:${ip}`)) return Response.json({ ok: false, reason: "rate_limited" }, { status: 429 });
  const body = zBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ ok: false, reason: "bad_request" }, { status: 400 });
  try {
    const intent = await completeJson(config, zAssistantIntent, assistantSystemPrompt(ASSISTANT_INTENTS, ASSISTANT_PERIODS), body.data.question, 12_000);
    return Response.json({ ok: true, model: config.model, intent });
  } catch (e) {
    const message = e instanceof AiProviderError ? e.message : "Unexpected AI error";
    console.error("[ai/assistant]", message);
    return Response.json({ ok: false, reason: "provider_error", message });
  }
}
