// The getting-started tour: whether it is showing, and whether it has been seen.

import { useSyncExternalStore } from "react";

export const TOUR_SEEN_KEY = "qorvii.tourSeen";
/** Set only when the person reaches the end, not when they skip. */
export const TOUR_DONE_KEY = "qorvii.tourDone";

let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function startTour() {
  open = true;
  emit();
}

/**
 * Close the tour and remember it, so it doesn't start by itself again.
 * `finished` is for reaching the last step: until then Home keeps offering it.
 */
export function endTour(finished = false) {
  open = false;
  localStorage.setItem(TOUR_SEEN_KEY, "1");
  if (finished) localStorage.setItem(TOUR_DONE_KEY, "1");
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Whether the person has gone through the whole tour. */
export function useTourDone() {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(TOUR_DONE_KEY) === "1");
}

export function tourSeen() {
  return localStorage.getItem(TOUR_SEEN_KEY) === "1";
}

export function useTourOpen() {
  return useSyncExternalStore(subscribe, () => open);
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
