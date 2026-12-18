// Back and forward for the in-memory router. A desktop app has no address
// bar, so the router keeps its own list of pages; this follows it so the
// header buttons know whether there is a page to go to.

import { useSyncExternalStore } from "react";

/** Type only, so no import cycle at run time. */
type AppRouter = typeof import("../app/router").router;

type Nav = { canBack: boolean; canForward: boolean };

let current: AppRouter | null = null;
let keys: string[] = [];
let index = 0;
let snap: Nav = { canBack: false, canForward: false };
const listeners = new Set<() => void>();

/** Starts following the router. Called once from main, after the router exists
 * (importing it here would be a cycle: the router imports the pages). */
export function initNavHistory(router: AppRouter) {
  current = router;
  keys = [router.state.location.key];
  index = 0;
  router.subscribe((state) => {
    const key = state.location.key;
    if (key === keys[index]) return;
    if (state.historyAction === "PUSH") {
      keys = [...keys.slice(0, index + 1), key];
      index = keys.length - 1;
    } else if (state.historyAction === "REPLACE") {
      keys = keys.map((k, i) => (i === index ? key : k));
    } else {
      const at = keys.indexOf(key);
      if (at >= 0) index = at;
    }
    const next = { canBack: index > 0, canForward: index < keys.length - 1 };
    if (next.canBack !== snap.canBack || next.canForward !== snap.canForward) {
      snap = next;
      listeners.forEach((l) => l());
    }
  });
}

export const goBack = () => void current?.navigate(-1);
export const goForward = () => void current?.navigate(1);

export function useNavHistory(): Nav {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
  );
}
