"use client";

import { DatabaseZap } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DataRecovery({ error, onReset }: { error: string; onReset: () => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-border bg-white p-6 text-center shadow-card">
        <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-red-50 text-red-600">
          <DatabaseZap className="size-5" />
        </div>
        <h1 className="text-base font-semibold text-slate-900">Your saved data could not be read</h1>
        <p className="mt-2 text-sm text-slate-600">The data in this browser does not match the expected format, so KedaiOS stopped instead of guessing.</p>
        <p className="mt-2 rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-500">{error}</p>
        <Button className="mt-4" variant="destructive" onClick={onReset}>
          Reset to fresh demo data
        </Button>
      </div>
    </div>
  );
}
