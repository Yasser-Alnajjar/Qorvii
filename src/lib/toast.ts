// One short message at a time at the foot of the window, such as "Path copied".

import { useSyncExternalStore } from "react";

export type Toast = { id: number; text: string; error: boolean };

let current: Toast | null = null;
let timer: number | undefined;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function toast(text: string, opts: { error?: boolean } = {}) {
  current = { id: nextId++, text, error: !!opts.error };
  window.clearTimeout(timer);
  timer = window.setTimeout(dismissToast, opts.error ? 6000 : 2400);
  emit();
}

export function dismissToast() {
  current = null;
  emit();
}

export function useToast() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
