import { locale, t } from "../i18n";
// Calendar dates as tasks store them: `YYYY-MM-DD`, in local time.

const pad = (n: number) => String(n).padStart(2, "0");

export function toIsoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayIso(now = new Date()) {
  return toIsoDate(now);
}

export function fromIso(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from today to `due`: negative when it's past. */
export function daysUntil(due: string, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((fromIso(due).getTime() - today.getTime()) / 86_400_000);
}

/** The moment a task is due: its date and time, or the end of that day. */
export function dueMoment(due: string, time: string | null) {
  const d = fromIso(due);
  if (time) {
    const [h, m] = time.split(":").map(Number);
    d.setHours(h, m, 0, 0);
  } else {
    d.setHours(23, 59, 59, 999);
  }
  return d;
}

/** Whole minutes from `now` to a timed due moment: negative once it has passed. */
export function minutesUntil(due: string, time: string, now = new Date()) {
  return Math.floor((dueMoment(due, time).getTime() - now.getTime()) / 60_000);
}

/** `13:30` as "1:30 PM". */
export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? t("AM") : t("PM")}`;
}

/** "9 Dec 1:30 PM": the date as a date, in other years with the year. */
export function formatDueAt(due: string, time: string, now = new Date()) {
  const d = fromIso(due);
  const date = d.toLocaleDateString(locale(), {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${date} ${formatTime(time)}`;
}

/** "Today", "Tomorrow", "Yesterday", "Dec 20", or "Jan 5, 2028" in other years. */
export function formatDue(due: string, now = new Date()) {
  const diff = daysUntil(due, now);
  if (diff === 0) return t("Today");
  if (diff === 1) return t("Tomorrow");
  if (diff === -1) return t("Yesterday");
  const d = fromIso(due);
  return d.toLocaleDateString(locale(), {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
