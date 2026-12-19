import { getLang, locale, t, tc } from "../i18n";
const arabicPlural = new Intl.PluralRules("ar");

/**
 * "3 files". Arabic counts its nouns four ways: the dual for two, said
 * without the number (the `two|word` entry), plural from 3 to 10, singular
 * (accusative, the `many|word` entry) from 11 to 99, and singular from 100:
 * "ملفان", "3 ملفات", "17 ملفاً", "100 ملف".
 */
export function plural(n: number, word: string, many = `${word}s`) {
  const count = n.toLocaleString(locale());
  if (getLang() === "ar") {
    switch (arabicPlural.select(n)) {
      case "one":
        return `${count} ${t(word)}`;
      case "two": {
        const dual = tc("two", word);
        return dual === t(word) ? `${count} ${t(many)}` : dual;
      }
      case "many":
        return `${count} ${tc("many", word)}`;
      case "other":
        return Number.isInteger(n) && n !== 0 ? `${count} ${t(word)}` : `${count} ${t(many)}`;
      default:
        return `${count} ${t(many)}`;
    }
  }
  return `${count} ${t(n === 1 ? word : many)}`;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} ${t("B")}`;
  const units = [t("KB"), t("MB"), t("GB"), t("TB")];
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
  return timeAgoMs(parseSqlTime(s).getTime(), now);
}

/** "just now", "5 min ago", "3 h ago", then the date. */
export function timeAgoMs(ms: number, now = Date.now()) {
  const d = new Date(ms);
  const secs = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (secs < 60) return t("just now");
  const mins = Math.round(secs / 60);
  if (mins < 60) return t("{n} min ago", { n: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t("{n} h ago", { n: hours });
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}

/** "Today", "Yesterday", "Dec 2", or "Feb 3, 2025" for other years. */
export function formatModified(ms: number | null, now = new Date()) {
  if (ms === null) return "—";
  const d = new Date(ms);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return t("Today");
  if (diff === 1) return t("Yesterday");
  return d.toLocaleDateString(locale(), {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "Missing since today" or "Missing for 3 days". */
export function missingFor(since: string, now = Date.now()) {
  const days = Math.floor((now - parseSqlTime(since).getTime()) / 86_400_000);
  return days < 1 ? t("Missing since today") : t("Missing for {days}", { days: plural(days, "day") });
}
