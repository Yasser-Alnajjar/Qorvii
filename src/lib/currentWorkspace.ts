// The workspace the whole window shows. Everything (tasks, notes, files,
// scripts, folders, search) belongs to one workspace, and this is the one the
// person picked in the sidebar. It is remembered between launches.

import { useSyncExternalStore } from "react";
import type { Workspace } from "./api";
import { useWorkspaces } from "./queries";

const KEY = "qorvii.workspace";

function read(): number | null {
  const n = Number(localStorage.getItem(KEY));
  return Number.isInteger(n) && n > 0 ? n : null;
}

let stored = read();
const listeners = new Set<() => void>();

export function setCurrentWorkspace(id: number) {
  if (id === stored) return;
  stored = id;
  localStorage.setItem(KEY, String(id));
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The id last picked, which may be gone: see {@link useCurrentWorkspace}. */
function useStoredId() {
  return useSyncExternalStore(subscribe, () => stored);
}

/**
 * The workspace being shown: the one picked if it still exists, otherwise the
 * first active one (they are sorted by name), otherwise any. `undefined` only
 * while the list loads, or when there are no workspaces at all.
 */
export function useCurrentWorkspace(): Workspace | undefined {
  const id = useStoredId();
  const list = useWorkspaces().data;
  if (!list || list.length === 0) return undefined;
  return list.find((w) => w.id === id) ?? list.find((w) => !w.archived) ?? list[0];
}
