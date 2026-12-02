import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "./logo";

/** Prerendered fallback while browser-only data loads. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 shrink-0 bg-navy-900 p-4 lg:block">
        <Logo />
        <div className="mt-8 space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-8 rounded-lg bg-white/5" />
          ))}
        </div>
      </aside>
      <div className="flex-1">
        <div className="h-16 border-b border-border bg-white" />
        <div className="mx-auto max-w-[1400px] space-y-4 p-8" aria-busy="true" aria-label="Loading your business">
          <Skeleton className="h-8 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      </div>
    </div>
  );
}
