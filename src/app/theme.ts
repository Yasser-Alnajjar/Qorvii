// The app's look: a mode (light, dark or follow the system) and, for each
// of light and dark, which theme to use. Built-in themes ship with the app;
// the user's own are kept here with the rest. All of it lives in the web
// view's storage, not the database, because it is needed before the first
// paint.

import { useSyncExternalStore } from "react";
import {
  BUILTIN_THEMES,
  DEFAULT_IDS,
  newThemeId,
  parseCustomThemes,
  themeVars,
  type Base,
  type Colors,
  type Theme,
} from "./themes";

import { t } from "../i18n";
export type ThemePref = "light" | "dark" | "system";

const MODE_KEY = "qorvii.theme";
const THEMES_KEY = "qorvii.themes";
/** The single accent colour choice of earlier versions. */
const LEGACY_ACCENT_KEY = "qorvii.accent";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

export type ThemeState = {
  mode: ThemePref;
  /** The theme used while the app is light, and while it is dark. */
  active: Record<Base, string>;
  /** The user's own themes. */
  custom: Theme[];
};

function readMode(): ThemePref {
  const v = localStorage.getItem(MODE_KEY);
  return v === "light" || v === "dark" ? v : "system";
}

function load(): ThemeState {
  let active: Record<Base, string> = { ...DEFAULT_IDS };
  let custom: Theme[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(THEMES_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      custom = parseCustomThemes(raw.custom);
      const all = [...BUILTIN_THEMES, ...custom];
      for (const base of ["light", "dark"] as const) {
        const t = all.find((x) => x.id === raw.active?.[base]);
        if (t && t.base === base) active[base] = t.id;
      }
    }
  } catch {
    active = { ...DEFAULT_IDS };
    custom = [];
  }
  const state: ThemeState = { mode: readMode(), active, custom };
  return migrateAccent(state);
}

/** An accent picked before themes existed becomes a theme of its own. */
function migrateAccent(state: ThemeState): ThemeState {
  const legacy = localStorage.getItem(LEGACY_ACCENT_KEY);
  if (legacy === null) return state;
  localStorage.removeItem(LEGACY_ACCENT_KEY);
  if (!/^#[0-9a-f]{6}$/i.test(legacy) || legacy.toLowerCase() === BUILTIN_THEMES[0].colors.accent) return state;
  const made = (["light", "dark"] as const).map((base): Theme => {
    const from = BUILTIN_THEMES.find((t) => t.id === DEFAULT_IDS[base]) as Theme;
    return {
      id: newThemeId(),
      name: t("{name} · custom accent", { name: from.name }),
      base,
      colors: { ...from.colors, accent: legacy.toLowerCase() },
    };
  });
  const next: ThemeState = {
    ...state,
    custom: [...state.custom, ...made],
    active: { light: made[0].id, dark: made[1].id },
  };
  localStorage.setItem(THEMES_KEY, JSON.stringify({ active: next.active, custom: next.custom }));
  return next;
}

let state = load();

export const allThemes = (s: ThemeState): Theme[] => [...BUILTIN_THEMES, ...s.custom];

function currentBase(s: ThemeState): Base {
  return s.mode === "dark" || (s.mode === "system" && media.matches) ? "dark" : "light";
}

/** The theme in use right now. */
export function activeTheme(s: ThemeState): Theme {
  const id = s.active[currentBase(s)];
  return allThemes(s).find((t) => t.id === id) ?? (BUILTIN_THEMES.find((t) => t.id === DEFAULT_IDS[currentBase(s)]) as Theme);
}

let applied: string[] = [];

function apply() {
  const root = document.documentElement;
  const theme = activeTheme(state);
  root.dataset.theme = theme.base;
  for (const k of applied) root.style.removeProperty(k);
  // The two defaults are exactly what tokens.css already says.
  const vars = DEFAULT_IDS[theme.base] === theme.id ? {} : themeVars(theme);
  applied = Object.keys(vars);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

function commit(next: ThemeState) {
  state = next;
  localStorage.setItem(THEMES_KEY, JSON.stringify({ active: state.active, custom: state.custom }));
  if (state.mode === "system") localStorage.removeItem(MODE_KEY);
  else localStorage.setItem(MODE_KEY, state.mode);
  apply();
  listeners.forEach((l) => l());
}

/** Call once before the first render so there is no flash of the wrong theme. */
export function initTheme() {
  apply();
  media.addEventListener("change", () => {
    if (state.mode === "system") apply();
  });
}

export function setThemePref(mode: ThemePref) {
  commit({ ...state, mode });
}

/** Uses a theme, and switches to the mode it belongs to so it shows. */
export function selectTheme(id: string) {
  const t = allThemes(state).find((x) => x.id === id);
  if (!t) return;
  commit({ ...state, mode: t.base, active: { ...state.active, [t.base]: t.id } });
}

/** Copies any theme into one the user can edit, and uses it. */
export function duplicateTheme(id: string): string | null {
  const from = allThemes(state).find((x) => x.id === id);
  if (!from) return null;
  const copy: Theme = {
    id: newThemeId(),
    name: t("{v} copy", { v: from.name.slice(0, 30) }),
    base: from.base,
    colors: { ...from.colors },
  };
  commit({ ...state, custom: [...state.custom, copy], mode: copy.base, active: { ...state.active, [copy.base]: copy.id } });
  return copy.id;
}

export type ThemePatch = { name?: string; base?: Base; colors?: Partial<Colors> };

/** Changes one of the user's own themes. Built-in themes are left alone. */
export function updateTheme(id: string, patch: ThemePatch) {
  const t = state.custom.find((x) => x.id === id);
  if (!t) return;
  const next: Theme = {
    ...t,
    name: patch.name ?? t.name,
    base: patch.base ?? t.base,
    colors: { ...t.colors, ...patch.colors },
  };
  const active = { ...state.active };
  let mode = state.mode;
  if (next.base !== t.base && state.active[t.base] === id) {
    // The theme in use moves to the other side: it stays in use there, and
    // the side it left goes back to its default.
    active[t.base] = DEFAULT_IDS[t.base];
    active[next.base] = id;
    mode = next.base;
  }
  commit({ ...state, mode, active, custom: state.custom.map((x) => (x.id === id ? next : x)) });
}

export function deleteTheme(id: string) {
  const t = state.custom.find((x) => x.id === id);
  if (!t) return;
  const active = { ...state.active };
  for (const b of ["light", "dark"] as const) if (active[b] === id) active[b] = DEFAULT_IDS[b];
  commit({ ...state, active, custom: state.custom.filter((x) => x.id !== id) });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useThemePref(): [ThemePref, (t: ThemePref) => void] {
  const value = useSyncExternalStore(subscribe, () => state.mode);
  return [value, setThemePref];
}

/** The whole theme state: mode, the theme chosen for each side, the user's own. */
export function useThemes(): ThemeState {
  return useSyncExternalStore(subscribe, () => state);
}
