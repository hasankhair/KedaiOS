import { connection } from "next/server";
import { getAiConfig } from "@/lib/ai/provider";

/** Reports whether an AI provider is configured. Never returns the key. */
export async function GET() {
  await connection();
  const config = getAiConfig();
  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return Response.json({
    ai: config ? { configured: true, provider: config.provider, model: config.model, baseUrl: new URL(config.baseUrl).host } : { configured: false },
    supabase: { configured: supabaseConfigured },
  });
}
