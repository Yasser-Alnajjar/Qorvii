// The getting-started tour: whether it is showing, and whether it has been seen.

import { useSyncExternalStore } from "react";

export const TOUR_SEEN_KEY = "qorvii.tourSeen";

let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function startTour() {
  open = true;
  emit();
}

/** Close the tour and remember it, so it doesn't start by itself again. */
export function endTour() {
  open = false;
  localStorage.setItem(TOUR_SEEN_KEY, "1");
  emit();
}

export function tourSeen() {
  return localStorage.getItem(TOUR_SEEN_KEY) === "1";
}

export function useTourOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
  );
}

// Steps can let the person do the thing right away, such as adding a folder.
// The part of the window that owns the action registers it here as a flow:
// it resolves once the person is done, true if it was done, false if cancelled.
export type TourFlow = () => Promise<boolean>;
const flows = new Map<string, TourFlow>();

/** Make `fn` available to the tour under `name`; returns the unregister. */
export function registerTourFlow(name: string, fn: TourFlow) {
  flows.set(name, fn);
  return () => {
    if (flows.get(name) === fn) flows.delete(name);
  };
}

export function runTourFlow(name: string): Promise<boolean> {
  const fn = flows.get(name);
  return fn ? fn() : Promise.resolve(false);
}
