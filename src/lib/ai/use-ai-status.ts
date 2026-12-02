"use client";

import { useEffect, useState } from "react";

export interface AiStatus {
  ai: { configured: true; provider: string; model: string; baseUrl: string } | { configured: false };
  supabase: { configured: boolean };
}

let cache: Promise<AiStatus | null> | null = null;

export function fetchAiStatus(): Promise<AiStatus | null> {
  cache ??= fetch("/api/ai/status", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<AiStatus>) : null))
    .catch(() => null);
  return cache;
}

/** Server-reported AI/storage configuration (no secrets). `undefined` while loading, `null` if unreachable. */
export function useAiStatus(): AiStatus | null | undefined {
  const [status, setStatus] = useState<AiStatus | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    fetchAiStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
