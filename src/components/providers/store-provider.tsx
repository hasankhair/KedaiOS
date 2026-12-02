"use client";

import { createContext, use, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { browser } from "react-dom";
import { createActions, type Actions } from "@/lib/data/actions";
import { LocalRepository } from "@/lib/data/repository";
import { Store, type StoreState } from "@/lib/data/store";
import type { Database } from "@/lib/domain/schemas";
import { DataRecovery } from "./data-recovery";

interface StoreContextValue {
  db: Database;
  mode: Store["mode"];
  actions: Actions;
}

const StoreContext = createContext<StoreContextValue | null>(null);

let singleton: { store: Store; actions: Actions } | null = null;
function getStore() {
  if (!singleton) {
    const store = new Store(new LocalRepository(window.localStorage));
    singleton = { store, actions: createActions(store) };
  }
  return singleton;
}

/**
 * Business data lives in the browser (demo mode), so this subtree renders only in the browser.
 * `use(browser())` suspends during prerendering; the nearest <Suspense> fallback becomes the initial HTML.
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  use(browser("KedaiOS demo data is stored in this browser's localStorage."));
  const { store, actions } = getStore();
  const state: StoreState = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const value = useMemo(() => (state.status === "ready" ? { db: state.db, mode: store.mode, actions } : null), [state, store, actions]);

  if (state.status === "corrupt" || !value) {
    return <DataRecovery error={state.status === "corrupt" ? state.error : "Unknown error"} onReset={() => actions.resetDemo()} />;
  }
  return <StoreContext value={value}>{children}</StoreContext>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}

export function useDb(): Database {
  return useStore().db;
}

export function useActions(): Actions {
  return useStore().actions;
}
