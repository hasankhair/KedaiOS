import { liveCtx } from "@/lib/domain/ids";
import { type Ctx, type Database, zDatabase } from "@/lib/domain/schemas";
import { transact } from "@/lib/services/transaction";
import { createDemoDatabase, createEmptyDatabase } from "./seed";
import type { LoadResult, Repository } from "./repository";

export type StoreState =
  | { status: "ready"; db: Database }
  | { status: "corrupt"; error: string };

/**
 * Client-side store. Every mutation runs inside `transact` (clone → mutate → check invariants) and is persisted
 * before subscribers are notified. A failed mutation or failed save leaves the previous state untouched.
 */
export class Store {
  private state: StoreState;
  private listeners = new Set<() => void>();

  constructor(private readonly repo: Repository) {
    this.state = this.init(repo.load());
    repo.onExternalChange(() => {
      const next = repo.load();
      if (next.status === "ok") this.set({ status: "ready", db: next.db });
    });
  }

  get mode() {
    return this.repo.mode;
  }

  private init(result: LoadResult): StoreState {
    if (result.status === "ok") return { status: "ready", db: result.db };
    if (result.status === "corrupt") return { status: "corrupt", error: result.error };
    const db = createDemoDatabase(new Date());
    this.repo.save(db);
    return { status: "ready", db };
  }

  getState = (): StoreState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(next: StoreState) {
    this.state = next;
    this.listeners.forEach((l) => l());
  }

  get db(): Database {
    if (this.state.status !== "ready") throw new Error("Data is not available");
    return this.state.db;
  }

  /** Runs a service function atomically and persists the result. */
  commit<T>(fn: (draft: Database, ctx: Ctx) => T): T {
    const ctx = liveCtx();
    const { db, result } = transact(this.db, (draft) => fn(draft, ctx));
    this.repo.save(db);
    this.set({ status: "ready", db });
    return result;
  }

  resetDemo(): void {
    const db = createDemoDatabase(new Date());
    this.repo.clear();
    this.repo.save(db);
    this.set({ status: "ready", db });
  }

  startEmpty(businessName: string): void {
    const db = createEmptyDatabase(new Date(), { businessName });
    db.settings.onboardingDismissed = true;
    this.repo.clear();
    this.repo.save(db);
    this.set({ status: "ready", db });
  }

  importBackup(json: string): void {
    const parsed = zDatabase.safeParse(JSON.parse(json));
    if (!parsed.success) throw new Error(`Backup file is not valid: ${parsed.error.issues[0]?.message ?? "unknown error"}`);
    this.repo.clear();
    this.repo.save(parsed.data);
    this.set({ status: "ready", db: parsed.data });
  }
}
