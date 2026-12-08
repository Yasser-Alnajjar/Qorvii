// Live indexer state. The Rust worker sends `index://progress` while it scans
// and `index://changed` when a folder's rows change; this module keeps the
// latest status per folder and refreshes the queries that show file counts.

import { useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import type { QueryClient } from "@tanstack/react-query";
import { api, type IndexStatus } from "./api";
import { queryKeys } from "./queries";

let statuses = new Map<number, IndexStatus>();
const listeners = new Set<() => void>();

function set(s: IndexStatus) {
  statuses = new Map(statuses).set(s.root_id, s);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The indexer's status for one folder, or undefined before its first scan. */
export function useIndexStatus(rootId: number): IndexStatus | undefined {
  return useSyncExternalStore(subscribe, () => statuses.get(rootId));
}

export function isBusy(s: IndexStatus | undefined) {
  return s?.state === "queued" || s?.state === "walking" || s?.state === "indexing";
}

/** Marks a folder as queued right away, before the worker reports. */
export function markQueued(rootId: number) {
  const prev = statuses.get(rootId);
  if (!isBusy(prev)) {
    set({ root_id: rootId, state: "queued", found: 0, done: 0, total: 0, message: null });
  }
}

/** Starts listening once, for the life of the app. */
export async function startIndexEvents(qc: QueryClient) {
  let pending: number | undefined;
  // Watcher bursts can send many events; refetch at most every 400ms.
  const refresh = () => {
    if (pending !== undefined) return;
    pending = window.setTimeout(() => {
      pending = undefined;
      void qc.invalidateQueries({ queryKey: queryKeys.roots });
      void qc.invalidateQueries({ queryKey: queryKeys.workspaces });
      void qc.invalidateQueries({ queryKey: queryKeys.files });
      void qc.invalidateQueries({ queryKey: queryKeys.scripts });
    }, 400);
  };

  await listen<IndexStatus>("index://progress", (e) => set(e.payload));
  await listen<{ root_id: number }>("index://changed", refresh);
  // Anything reported before the listeners were attached.
  for (const s of await api.indexStatus()) {
    if (!statuses.has(s.root_id)) set(s);
  }
  refresh();
}
