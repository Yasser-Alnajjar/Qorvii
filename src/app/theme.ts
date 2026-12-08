import { useSyncExternalStore } from "react";

export type ThemePref = "light" | "dark" | "system";

const STORAGE_KEY = "qorvii.theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function readPref(): ThemePref {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "light" || v === "dark" ? v : "system";
}

let pref: ThemePref = readPref();

function apply() {
  const dark = pref === "dark" || (pref === "system" && media.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

// Accent colour. Kept in the web view's storage like the theme, so the
// first paint already has it.

export const ACCENTS = [
  { value: "#0b5d63", label: "Teal" },
  { value: "#3b5bdb", label: "Blue" },
  { value: "#c2410c", label: "Rust" },
  { value: "#334155", label: "Slate" },
] as const;
export const DEFAULT_ACCENT = ACCENTS[0].value;
const ACCENT_KEY = "qorvii.accent";

function readAccent(): string {
  const v = localStorage.getItem(ACCENT_KEY);
  return v && /^#[0-9a-f]{6}$/i.test(v) ? v : DEFAULT_ACCENT;
}

let accent = readAccent();

function applyAccent() {
  const style = document.documentElement.style;
  if (accent === DEFAULT_ACCENT) style.removeProperty("--accent");
  else style.setProperty("--accent", accent);
}

export function setAccent(next: string) {
  accent = next;
  if (next === DEFAULT_ACCENT) localStorage.removeItem(ACCENT_KEY);
  else localStorage.setItem(ACCENT_KEY, next);
  applyAccent();
  listeners.forEach((l) => l());
}

export function useAccent(): [string, (a: string) => void] {
  const value = useSyncExternalStore(subscribe, () => accent);
  return [value, setAccent];
}

/** Call once before the first render so there is no flash of the wrong theme. */
export function initTheme() {
  apply();
  applyAccent();
  media.addEventListener("change", () => {
    if (pref === "system") apply();
  });
}

export function setThemePref(next: ThemePref) {
  pref = next;
  if (next === "system") localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, next);
  apply();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useThemePref(): [ThemePref, (t: ThemePref) => void] {
  const value = useSyncExternalStore(subscribe, () => pref);
  return [value, setThemePref];
}
