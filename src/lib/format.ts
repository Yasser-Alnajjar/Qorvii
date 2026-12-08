export function plural(n: number, word: string, many = `${word}s`) {
  return `${n.toLocaleString()} ${n === 1 ? word : many}`;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** SQLite's `datetime('now')` is UTC without a zone: "2026-12-08 13:49:49". */
export function parseSqlTime(s: string) {
  return new Date(`${s.replace(" ", "T")}Z`);
}

export function timeAgo(s: string, now = Date.now()) {
  const d = parseSqlTime(s);
  const secs = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** "Today", "Yesterday", "Dec 2", or "Feb 3, 2025" for other years. */
export function formatModified(ms: number | null, now = new Date()) {
  if (ms === null) return "—";
  const d = new Date(ms);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "Missing since today" or "Missing for 3 days". */
export function missingFor(since: string, now = Date.now()) {
  const days = Math.floor((now - parseSqlTime(since).getTime()) / 86_400_000);
  return days < 1 ? "Missing since today" : `Missing for ${plural(days, "day")}`;
}
