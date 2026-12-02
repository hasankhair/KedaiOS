import { type Database, zDatabase } from "@/lib/domain/schemas";

export type StorageMode = "demo-local" | "supabase";

export type LoadResult =
  | { status: "ok"; db: Database }
  | { status: "empty" }
  | { status: "corrupt"; error: string; raw: string };

/**
 * Persistence boundary. Services never touch storage; the store commits whole validated snapshots through a
 * Repository. A Supabase implementation maps the snapshot to the tables in supabase/migrations (see design.md).
 */
export interface Repository {
  readonly mode: StorageMode;
  load(): LoadResult;
  save(db: Database): void;
  clear(): void;
  /** Subscribe to external changes (e.g. another browser tab). */
  onExternalChange(cb: () => void): () => void;
}

const PREFIX = "kedaios:v1";

/** localStorage repository. Data is namespaced per business id so businesses never share records. */
export class LocalRepository implements Repository {
  readonly mode = "demo-local" as const;
  constructor(private readonly storage: Storage = window.localStorage) {}

  private get activeKey() {
    return `${PREFIX}:active-business`;
  }

  private dbKey(businessId: string) {
    return `${PREFIX}:business:${businessId}`;
  }

  load(): LoadResult {
    const businessId = this.storage.getItem(this.activeKey);
    if (!businessId) return { status: "empty" };
    const raw = this.storage.getItem(this.dbKey(businessId));
    if (!raw) return { status: "empty" };
    try {
      const parsed = zDatabase.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { status: "corrupt", error: `${issue.path.join(".")}: ${issue.message}`, raw };
      }
      if (parsed.data.business.id !== businessId) return { status: "corrupt", error: "Business id mismatch", raw };
      return { status: "ok", db: parsed.data };
    } catch (e) {
      return { status: "corrupt", error: e instanceof Error ? e.message : "Invalid JSON", raw };
    }
  }

  save(db: Database): void {
    try {
      this.storage.setItem(this.dbKey(db.business.id), JSON.stringify(db));
      this.storage.setItem(this.activeKey, db.business.id);
    } catch (e) {
      if (e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22)) {
        throw new Error("Browser storage is full. Remove large receipt images or export a backup and reset demo data.");
      }
      throw e;
    }
  }

  clear(): void {
    const businessId = this.storage.getItem(this.activeKey);
    if (businessId) this.storage.removeItem(this.dbKey(businessId));
    this.storage.removeItem(this.activeKey);
  }

  onExternalChange(cb: () => void): () => void {
    const handler = (e: StorageEvent) => {
      if (e.key?.startsWith(PREFIX)) cb();
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }
}
