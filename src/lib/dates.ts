// Calendar dates as tasks store them: `YYYY-MM-DD`, in local time.

const pad = (n: number) => String(n).padStart(2, "0");

export function toIsoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayIso(now = new Date()) {
  return toIsoDate(now);
}

function fromIso(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from today to `due`: negative when it's past. */
export function daysUntil(due: string, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((fromIso(due).getTime() - today.getTime()) / 86_400_000);
}

/** "Today", "Tomorrow", "Yesterday", "Dec 20", or "Jan 5, 2028" in other years. */
export function formatDue(due: string, now = new Date()) {
  const diff = daysUntil(due, now);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const d = fromIso(due);
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
