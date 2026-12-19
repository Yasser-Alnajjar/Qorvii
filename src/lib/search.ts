// Whether the ⌘K palette is open. Anything can open it: the sidebar button,
// the keyboard shortcut in the window, or the global shortcut (M8).

import { useSyncExternalStore } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, type SearchScope } from "./api";
import { queryKeys } from "./queries";

import { t } from "../i18n";
let open = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export const openSearch = () => set(true);
export const closeSearch = () => set(false);
export const toggleSearch = () => set(!open);

/**
 * What the palette shows when it opens. The last query is kept between
 * openings, like Spotlight. A query handed in by `searchFor` keeps the caret
 * at its end; a reopened palette selects the old query so typing replaces it.
 */
export const paletteQuery = { last: "", typedIn: false };

/** Opens the palette with `q` already typed. */
export function searchFor(q: string) {
  paletteQuery.last = q;
  paletteQuery.typedIn = true;
  set(true);
}

export function useSearchOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
}

export const isMac = navigator.userAgent.includes("Mac");
/** ⌘ on macOS, Ctrl elsewhere. */
export const modKey = (e: { metaKey: boolean; ctrlKey: boolean }) => (isMac ? e.metaKey : e.ctrlKey);
export const MOD = isMac ? "⌘" : t("Ctrl+");

/**
 * Results for a query. Kept under the files key, so a change to files (or an
 * index event) refreshes an open palette too.
 */
export function useSearch(q: string, scope: SearchScope) {
  const query = q.trim();
  return useQuery({
    queryKey: [...queryKeys.files, "search", query, scope],
    queryFn: () => api.search(query, scope),
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 2_000,
  });
}
