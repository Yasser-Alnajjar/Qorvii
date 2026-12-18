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

// Batches that have been put back, so a screen still showing their result
// (the Organize tab) can tell it is out of date when the Undo bar did it.
let undone: ReadonlySet<number> = new Set();

export function markUndone(batches: number[]) {
  undone = new Set([...undone, ...batches]);
  emit();
}

export function useUndone() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => undone,
  );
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
