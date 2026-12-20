// The getting-started tour: whether it is showing, and whether it has been seen.

import { useSyncExternalStore } from "react";
import { api, type Settings } from "./api";

export const LEGACY_SEEN_KEY = "qorvii.tourSeen";
/** Set only when the person reaches the end, not when they skip. */
export const LEGACY_DONE_KEY = "qorvii.tourDone";

let open = false;
// Whether the tour was shown and finished is kept with the data (the settings
// table), so a fresh database starts the tour and a restored one doesn't.
// Until it is read, the tour counts as done so nothing offers it by mistake.
let seen = false;
let done = true;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function save(patch: Partial<Pick<Settings, "tour_seen" | "tour_done">>) {
  void api.settingsSet(patch).catch(() => undefined);
}

/** Takes the saved state, once the settings are read. */
export function loadTour(s: Pick<Settings, "tour_seen" | "tour_done">) {
  seen = s.tour_seen;
  done = s.tour_done;
  emit();
}

export function startTour() {
  open = true;
  emit();
}

/**
 * Close the tour and remember it, so it doesn't start by itself again.
 * `finished` is for reaching the last step: until then the overview keeps offering it.
 */
export function endTour(finished = false) {
  open = false;
  seen = true;
  if (finished) done = true;
  save(finished ? { tour_seen: true, tour_done: true } : { tour_seen: true });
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
  return useSyncExternalStore(subscribe, () => done);
}

export function tourSeen() {
  return seen;
}

/** Whether the tour was shown (false until the saved state is read). */
export function useTourSeen() {
  return useSyncExternalStore(subscribe, () => seen);
}

/**
 * For someone who was using the app before the tour lived in the database:
 * they are not new, so it must not start by itself later (say, after deleting
 * every workspace). What the web view remembered about finishing it is kept.
 */
export function markTourSeen() {
  const finished = localStorage.getItem(LEGACY_DONE_KEY) === "1";
  localStorage.removeItem(LEGACY_SEEN_KEY);
  localStorage.removeItem(LEGACY_DONE_KEY);
  seen = true;
  if (finished) done = true;
  save(finished ? { tour_seen: true, tour_done: true } : { tour_seen: true });
  emit();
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

export function hasTourFlow(name: string) {
  return flows.has(name);
}

export function runTourFlow(name: string): Promise<boolean> {
  const fn = flows.get(name);
  return fn ? fn() : Promise.resolve(false);
}
