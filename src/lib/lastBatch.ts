// The Organize batch(es) just applied, kept until undone or dismissed so the
// Undo bar can stay up after the dialog closes. Memory only: after a restart
// the folder's History tab still has every batch.

import { useSyncExternalStore } from "react";

export type LastBatch = { batches: number[]; done: number };

let current: LastBatch | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function setLastBatch(b: LastBatch | null) {
  current = b && b.batches.length > 0 && b.done > 0 ? b : null;
  emit();
}

export function useLastBatch() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
