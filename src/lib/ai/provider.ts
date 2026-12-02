/**
 * Server-only AI provider abstraction. Works with any OpenAI-compatible Chat Completions endpoint
 * (OpenAI, Groq, OpenRouter, Together, local Ollama, ...). Secrets come from server env and never reach the client.
 * Import this module only from route handlers.
 */
import type { ZodType } from "zod";

export interface AiConfig {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export class AiProviderError extends Error {
  constructor(message: string, readonly kind: "http" | "timeout" | "invalid_json" | "schema") {
    super(message);
    this.name = "AiProviderError";
  }
}

export function getAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig | null {
  const apiKey = env.AI_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    provider: env.AI_PROVIDER?.trim() || "openai-compatible",
    baseUrl: (env.AI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: env.AI_MODEL?.trim() || "gpt-4o-mini",
    apiKey,
  };
}

/** Asks the model for a JSON object and validates it. Throws AiProviderError on any failure. */
export async function completeJson<T>(config: AiConfig, schema: ZodType<T>, system: string, user: string, timeoutMs = 20_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new AiProviderError(timeout ? "AI provider timed out" : "Could not reach AI provider", timeout ? "timeout" : "http");
  }
  if (!res.ok) {
    throw new AiProviderError(`AI provider returned HTTP ${res.status}`, "http");
  }
  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new AiProviderError("AI provider returned an empty response", "invalid_json");
  let json: unknown;
  try {
    json = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AiProviderError("AI provider returned invalid JSON", "invalid_json");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AiProviderError(`AI output failed validation (${issue?.path.join(".")}: ${issue?.message})`, "schema");
  }
  return parsed.data;
}

/** Best-effort per-instance rate limiter (serverless instances each keep their own window). */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return true;
}
