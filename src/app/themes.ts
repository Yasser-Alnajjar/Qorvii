// What a theme is: a handful of colours the user can edit. Everything else
// the app's CSS uses (tints, text on buttons, priorities) is derived from
// them, so a theme stays small and every combination is readable.

export type Base = "light" | "dark";

/** The colours a theme sets. Each has a role the editor explains. */
export const COLOR_KEYS = ["accent", "bg", "side", "ink", "muted", "rule", "chip", "danger", "warn"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type Colors = Record<ColorKey, string>;

export type Theme = {
  id: string;
  name: string;
  /** Decides form controls, scrollbars and how the accent is lifted on dark. */
  base: Base;
  colors: Colors;
  /** Ships with the app: can be used and copied, not edited. */
  builtin?: boolean;
  /** The well-known theme a built-in one follows. */
  origin?: string;
};

export const COLOR_ROLES: { key: ColorKey; label: string; hint: string }[] = [
  { key: "accent", label: "Accent", hint: "Primary buttons, links, the open page in the sidebar, focus rings" },
  { key: "bg", label: "Background", hint: "The main area behind every page, dialogs, inputs" },
  { key: "side", label: "Sidebar", hint: "The side panel and zebra stripes" },
  { key: "ink", label: "Text", hint: "Titles, body text and icons" },
  { key: "muted", label: "Secondary text", hint: "Descriptions, counts, hints, placeholders" },
  { key: "rule", label: "Borders", hint: "Lines between sections, card and input outlines" },
  { key: "chip", label: "Surfaces", hint: "Chips, code blocks, hover and segmented controls" },
  { key: "danger", label: "Danger", hint: "Delete buttons, errors, high priority" },
  { key: "warn", label: "Warning", hint: "Late and nearly-due tasks" },
];

export const DEFAULT_IDS: Record<Base, string> = { light: "light", dark: "dark" };

const KEYS_IN_ORDER = ["accent", "bg", "side", "ink", "muted", "rule", "chip", "danger", "warn"] as const;

function builtin(
  id: string,
  name: string,
  base: Base,
  origin: string | undefined,
  values: readonly [string, string, string, string, string, string, string, string, string],
): Theme {
  const colors = Object.fromEntries(KEYS_IN_ORDER.map((k, i) => [k, values[i]])) as Colors;
  return { id, name, base, colors, builtin: true, origin };
}

/** Qorvii's own two come first and are the defaults. The rest follow the
 * palettes of well-known editor themes, fitted to the nine roles above
 * (the editor's own colours, not their syntax colours). */
export const BUILTIN_THEMES: Theme[] = [
  builtin("light", "Light", "light", undefined, ["#0b5d63", "#ffffff", "#f4f6f6", "#14161a", "#5b6670", "#e2e7e8", "#eef2f2", "#c0392b", "#b4410c"]),
  builtin("dark", "Dark", "dark", undefined, ["#0b5d63", "#10171a", "#0b1113", "#e6ecec", "#93a2a3", "#22302f", "#18242a", "#ef6f5e", "#f29a6b"]),

  builtin("github-light", "GitHub Light", "light", "GitHub", ["#0969da", "#ffffff", "#f6f8fa", "#1f2328", "#59636e", "#d1d9e0", "#eff2f5", "#cf222e", "#bc4c00"]),
  builtin("horizon-bright", "Horizon Bright", "light", "Horizon", ["#da103f", "#fdf0ed", "#f9e3dd", "#403c3d", "#6e6162", "#f0d3cb", "#f7e1db", "#da103f", "#c4562a"]),
  builtin("catppuccin-latte", "Catppuccin Latte", "light", "Catppuccin", ["#8839ef", "#eff1f5", "#e6e9ef", "#4c4f69", "#5c5f77", "#ccd0da", "#dce0e8", "#d20f39", "#c24d0a"]),
  builtin("solarized-light", "Solarized Light", "light", "Solarized", ["#268bd2", "#fdf6e3", "#eee8d5", "#586e75", "#5f7479", "#ddd6c1", "#e8e1cc", "#dc322f", "#cb4b16"]),
  builtin("gruvbox-light", "Gruvbox Light", "light", "Gruvbox", ["#b57614", "#fbf1c7", "#f2e5bc", "#3c3836", "#6f6355", "#d5c4a1", "#ebdbb2", "#cc241d", "#af3a03"]),

  builtin("github-dark", "GitHub Dark", "dark", "GitHub", ["#1f6feb", "#0d1117", "#010409", "#e6edf3", "#9198a1", "#3d444d", "#151b23", "#f85149", "#d29922"]),
  builtin("github-dimmed", "GitHub Dark Dimmed", "dark", "GitHub", ["#316dca", "#22272e", "#1c2128", "#adbac7", "#8b98a5", "#444c56", "#2d333b", "#e5534b", "#c69026"]),
  builtin("horizon", "Horizon", "dark", "Horizon", ["#e95678", "#1c1e26", "#16161c", "#d5d8da", "#8b8fb0", "#2e303e", "#232530", "#f43e5c", "#fab795"]),
  builtin("dracula", "Dracula", "dark", "Dracula", ["#bd93f9", "#282a36", "#21222c", "#f8f8f2", "#9aa5d0", "#44475a", "#343746", "#ff5555", "#ffb86c"]),
  builtin("one-dark", "One Dark", "dark", "Atom", ["#61afef", "#282c34", "#21252b", "#abb2bf", "#959ca9", "#3e4451", "#2c313a", "#e06c75", "#d19a66"]),
  builtin("tokyo-night", "Tokyo Night", "dark", "Tokyo Night", ["#7aa2f7", "#1a1b26", "#16161e", "#c0caf5", "#8089b3", "#292e42", "#24283b", "#f7768e", "#e0af68"]),
  builtin("catppuccin-mocha", "Catppuccin Mocha", "dark", "Catppuccin", ["#cba6f7", "#1e1e2e", "#181825", "#cdd6f4", "#a6adc8", "#45475a", "#313244", "#f38ba8", "#fab387"]),
  builtin("solarized-dark", "Solarized Dark", "dark", "Solarized", ["#268bd2", "#002b36", "#00212b", "#93a1a1", "#7d9096", "#0d3a45", "#073642", "#dc322f", "#cb4b16"]),
  builtin("gruvbox-dark", "Gruvbox Dark", "dark", "Gruvbox", ["#d79921", "#282828", "#1d2021", "#ebdbb2", "#a89984", "#504945", "#32302f", "#fb4934", "#fe8019"]),
  builtin("nord", "Nord", "dark", "Nord", ["#5e81ac", "#2e3440", "#272c36", "#eceff4", "#a3adbf", "#3b4252", "#353c4a", "#bf616a", "#d08770"]),
  builtin("rose-pine", "Rosé Pine", "dark", "Rosé Pine", ["#c4a7e7", "#191724", "#14121f", "#e0def4", "#908caa", "#26233a", "#1f1d2e", "#eb6f92", "#f6c177"]),
];

export const isHex = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);

/** `#abc` or `abc` as `#aabbcc`, else null. For hex typed by hand. */
export function normalizeHex(raw: string): string | null {
  let s = raw.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toLowerCase()}` : null;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Whichever of white or near-black reads better on `bg`. */
export function readableOn(bg: string, light = "#ffffff", dark = "#1a0d0b") {
  return contrast(bg, light) >= contrast(bg, dark) ? light : dark;
}

const PRIORITY: Record<Base, { low: string; med: string }> = {
  light: { low: "#2f855a", med: "#b7791f" },
  dark: { low: "#5fbf8a", med: "#e5b44c" },
};

/** Every CSS variable a theme sets, derived ones included. */
export function themeVars(t: Theme): Record<string, string> {
  const c = t.colors;
  const dark = t.base === "dark";
  const acc = dark ? `color-mix(in srgb, ${c.accent} 50%, #ffffff)` : c.accent;
  return {
    "--accent": c.accent,
    "--bg": c.bg,
    "--side": c.side,
    "--ink": c.ink,
    "--muted": c.muted,
    "--rule": c.rule,
    "--chip": c.chip,
    "--hi": `color-mix(in srgb, ${c.accent} ${dark ? 28 : 11}%, transparent)`,
    "--acc": acc,
    "--on-accent": readableOn(c.accent, "#ffffff", "#10171a"),
    "--danger": c.danger,
    "--on-danger": readableOn(c.danger),
    "--warn": c.warn,
    "--pri-low": PRIORITY[t.base].low,
    "--pri-med": PRIORITY[t.base].med,
    "--pri-high": c.danger,
    "--logo-ring": acc,
    "color-scheme": t.base,
  };
}

/** A unique id for a copy the user makes. */
export const newThemeId = () => `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Parses what was stored; anything malformed is dropped, never thrown. */
export function parseCustomThemes(raw: unknown): Theme[] {
  if (!Array.isArray(raw)) return [];
  const out: Theme[] = [];
  const seen = new Set(BUILTIN_THEMES.map((t) => t.id));
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { id, name, base, colors } = item as Record<string, unknown>;
    if (typeof id !== "string" || seen.has(id) || typeof name !== "string") continue;
    if (base !== "light" && base !== "dark") continue;
    if (!colors || typeof colors !== "object") continue;
    const c = colors as Record<string, unknown>;
    if (!COLOR_KEYS.every((k) => isHex(c[k]))) continue;
    seen.add(id);
    out.push({ id, name: name.slice(0, 40) || "Theme", base, colors: Object.fromEntries(COLOR_KEYS.map((k) => [k, (c[k] as string).toLowerCase()])) as Colors });
  }
  return out;
}
