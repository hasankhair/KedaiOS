import { type ReactNode, Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { StoreProvider } from "@/components/providers/store-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <StoreProvider>
        <AppShell>{children}</AppShell>
      </StoreProvider>
    </Suspense>
  );
}
