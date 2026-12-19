// Updates from the GitHub releases. Qorvii checks once shortly after it opens,
// and again when asked in Settings; nothing is downloaded until the person
// chooses Install. On Windows the installer runs per user, so no admin
// prompt appears.

import { useSyncExternalStore } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { toast } from "./toast";
import { t } from "../i18n";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "latest" }
  | { kind: "available"; version: string; notes?: string }
  | { kind: "downloading"; version: string; percent: number | null }
  | { kind: "error"; message: string };

let state: UpdateState = { kind: "idle" };
let pending: Update | null = null;
const listeners = new Set<() => void>();

function set(next: UpdateState) {
  state = next;
  listeners.forEach((l) => l());
}

export function useUpdateState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

function message(e: unknown) {
  const text = e instanceof Error ? e.message : String(e);
  // latest.json is missing or unreadable: no release with updates published yet, or no connection.
  if (/valid release JSON/i.test(text)) return t("No update information could be found. Check your internet connection, or try again later.");
  return text;
}

export async function checkForUpdate({ quiet = false } = {}) {
  if (state.kind === "checking" || state.kind === "downloading") return;
  set({ kind: "checking" });
  try {
    const update = await check();
    pending = update;
    if (update) {
      set({ kind: "available", version: update.version, notes: update.body });
      if (quiet) toast(t("Qorvii {version} is available. Install it from Settings.", { version: update.version }));
    } else {
      set({ kind: "latest" });
    }
  } catch (e) {
    // A quiet check fails offline or in development; that's not worth a message.
    set(quiet ? { kind: "idle" } : { kind: "error", message: message(e) });
    if (quiet) console.warn("Update check failed:", e);
  }
}

export async function installUpdate() {
  const update = pending;
  if (!update || state.kind !== "available") return;
  const version = update.version;
  set({ kind: "downloading", version, percent: null });
  try {
    let total = 0;
    let done = 0;
    await update.downloadAndInstall((ev) => {
      if (ev.event === "Started") total = ev.data.contentLength ?? 0;
      else if (ev.event === "Progress") {
        done += ev.data.chunkLength;
        set({ kind: "downloading", version, percent: total ? Math.min(100, Math.round((done / total) * 100)) : null });
      }
    });
    // Windows closes the app to run the installer, so this runs on macOS and Linux.
    await relaunch();
  } catch (e) {
    set({ kind: "error", message: message(e) });
  }
}

/** The first check, a little after start so it doesn't compete with indexing. */
export function startUpdateChecks() {
  if (import.meta.env.DEV) return;
  window.setTimeout(() => void checkForUpdate({ quiet: true }), 10_000);
}
