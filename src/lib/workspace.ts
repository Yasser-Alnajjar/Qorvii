import type { EnvVar } from "./api";

/** Colours offered when creating a workspace. Mid-tone so they read on light and dark. */
export const WORKSPACE_COLORS = [
  "#0e8a7e",
  "#4c6ef5",
  "#c2410c",
  "#9c36b5",
  "#d6336c",
  "#2f9e44",
  "#e8a317",
  "#64748b",
] as const;

/** A colour the existing workspaces use least, so new ones look distinct. */
export function nextColor(used: (string | null)[]): string {
  const counts = new Map<string, number>(WORKSPACE_COLORS.map((c) => [c, 0]));
  for (const c of used) if (c && counts.has(c)) counts.set(c, counts.get(c)! + 1);
  let best: string = WORKSPACE_COLORS[0];
  for (const c of WORKSPACE_COLORS) if (counts.get(c)! < counts.get(best)!) best = c;
  return best;
}

/** Same rule as the Rust side: letters, digits and _, not starting with a digit. */
export const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Lines like `KEY=value` (a .env file). `export ` and matching quotes are
 * stripped; comments and blank lines are skipped. Returns null for text that
 * doesn't look like that, so a normal paste goes through.
 */
export function parseDotenv(text: string): EnvVar[] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (lines.length === 0 || !lines.every((l) => l.includes("="))) return null;
  return lines.map((line) => {
    const eq = line.indexOf("=");
    const key = line.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0])) {
      value = value.slice(1, -1);
    }
    return { key, value };
  });
}
