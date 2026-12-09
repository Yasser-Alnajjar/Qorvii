// Deadline alerts: tell the user when an open task is due soon or overdue.
// Preferences live in the web view's storage, like the theme.

import { useEffect, useSyncExternalStore } from "react";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { Task } from "./api";
import { daysUntil, dueMoment, formatDue, formatDueAt, formatTime, minutesUntil, todayIso } from "./dates";
import { useTasks } from "./tasks";
import { toast } from "./toast";

export type AlertPrefs = {
  enabled: boolean;
  /** For tasks with a date only: days ahead to start alerting. */
  leadDays: number;
  /** For tasks with a time: minutes ahead of it to alert. */
  leadMinutes: number;
};

const PREFS_KEY = "qorvii.deadlines";
const SEEN_KEY = "qorvii.deadlines.seen";
const TIMED_KEY = "qorvii.deadlines.timed";
const SNOOZE_KEY = "qorvii.deadlines.snooze";
const DEFAULTS: AlertPrefs = { enabled: true, leadDays: 1, leadMinutes: 60 };
export const MAX_LEAD_DAYS = 14;
export const LEAD_MINUTE_OPTIONS = [5, 10, 15, 30, 60, 120, 180, 360, 1440];

export function leadMinutesLabel(m: number) {
  if (m >= 1440) return `${m / 1440} day before`;
  if (m >= 60) return `${m / 60} ${m === 60 ? "hour" : "hours"} before`;
  return `${m} minutes before`;
}

const listeners = new Set<() => void>();

function readPrefs(): AlertPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
    if (v && typeof v.enabled === "boolean" && Number.isInteger(v.leadDays)) {
      return {
        enabled: v.enabled,
        leadDays: Math.min(Math.max(v.leadDays, 0), MAX_LEAD_DAYS),
        leadMinutes:
          Number.isInteger(v.leadMinutes) && v.leadMinutes >= 1 ? v.leadMinutes : DEFAULTS.leadMinutes,
      };
    }
  } catch {
    /* fall through to the defaults */
  }
  return DEFAULTS;
}

let prefs = readPrefs();

export function setAlertPrefs(patch: Partial<AlertPrefs>) {
  prefs = { ...prefs, ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  listeners.forEach((l) => l());
}

export function useAlertPrefs(): [AlertPrefs, (p: Partial<AlertPrefs>) => void] {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => prefs,
  );
  return [value, setAlertPrefs];
}

/** Is an open task close enough to its deadline to alert (or already past it)? */
export function isNearing(t: Task, p: Pick<AlertPrefs, "leadDays" | "leadMinutes">, now = new Date()) {
  if (t.status === "done" || !t.due) return false;
  if (t.due_time) return minutesUntil(t.due, t.due_time, now) <= p.leadMinutes;
  return daysUntil(t.due, now) <= p.leadDays;
}

/** Has the deadline passed? A date alone is late once its day is over. */
export function isLate(t: Task, now = new Date()) {
  if (t.status === "done" || !t.due) return false;
  return t.due_time ? minutesUntil(t.due, t.due_time, now) < 0 : daysUntil(t.due, now) < 0;
}

/** Open tasks near their deadline, soonest first. */
export function dueSoon(tasks: Task[], p: Pick<AlertPrefs, "leadDays" | "leadMinutes">, now = new Date()) {
  return tasks
    .filter((t) => isNearing(t, p, now))
    .sort((a, b) => dueMoment(a.due!, a.due_time).getTime() - dueMoment(b.due!, b.due_time).getTime());
}

function minutesWording(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** How a due date reads in an alert: "overdue by 2 days", "due in 45 min". */
export function dueWording(t: Pick<Task, "due" | "due_time">) {
  const due = t.due!;
  if (t.due_time) {
    const m = minutesUntil(due, t.due_time);
    if (m < 0) return m > -60 ? `overdue by ${minutesWording(-m)}` : `overdue since ${formatDueAt(due, t.due_time)}`;
    if (m === 0) return "due now";
    if (m < 24 * 60 && daysUntil(due) === 0) return `due in ${minutesWording(m)} (${formatTime(t.due_time)})`;
    return `due ${formatDueAt(due, t.due_time)}`;
  }
  const d = daysUntil(due);
  if (d < 0) return `overdue by ${-d} ${d === -1 ? "day" : "days"}`;
  if (d === 0) return "due today";
  return d === 1 ? "due tomorrow" : `due ${formatDue(due)}`;
}

// A date-only task is announced once per day for the due date it has. A
// timed one is announced once when it enters its window and once when it
// passes its time; moving the date or time announces it again.
function loadSet(key: string, day?: string): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    if (day === undefined && Array.isArray(v)) return new Set(v);
    if (day !== undefined && v?.day === day && Array.isArray(v.keys)) return new Set(v.keys);
  } catch {
    /* start fresh */
  }
  return new Set();
}

const seenToday = () => loadSet(SEEN_KEY, todayIso());
const seenTimed = () => loadSet(TIMED_KEY);

function saveSeen(keys: Set<string>) {
  localStorage.setItem(SEEN_KEY, JSON.stringify({ day: todayIso(), keys: [...keys] }));
}

function saveTimed(keys: Set<string>) {
  // Keep it from growing without end.
  localStorage.setItem(TIMED_KEY, JSON.stringify([...keys].slice(-300)));
}

function loadSnooze(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? "null");
    if (v && typeof v === "object") return v;
  } catch {
    /* none */
  }
  return {};
}

/** Silences a task's alerts for a while; it alerts again once the time is up. */
export function snoozeTask(id: number, minutes: number) {
  const map = loadSnooze();
  map[id] = Date.now() + minutes * 60_000;
  localStorage.setItem(SNOOZE_KEY, JSON.stringify(map));
  // Forget what was announced, so it is announced afresh after the snooze.
  const mine = (k: string) => k.startsWith(`${id}:`);
  const seen = seenToday();
  [...seen].filter(mine).forEach((k) => seen.delete(k));
  saveSeen(seen);
  const timed = seenTimed();
  [...timed].filter(mine).forEach((k) => timed.delete(k));
  saveTimed(timed);
}

/**
 * The system's own notification sound. macOS treats any name as a sound file,
 * so "default" would be silent there: it needs Apple's default-sound constant.
 */
function osSound() {
  const ua = navigator.userAgent;
  if (/mac/i.test(ua)) return "NSUserNotificationDefaultSoundName";
  if (/linux/i.test(ua) && !/android/i.test(ua)) return "message-new-instant";
  return "default";
}

async function osNotify(title: string, body: string) {
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === "granted";
    if (ok) {
      sendNotification({ title, body, sound: osSound() });
      return true;
    }
  } catch {
    /* no notification support here: the in-app toast covers it */
  }
  return false;
}

async function announce(tasks: Task[]) {
  const body =
    tasks.length === 1
      ? `“${tasks[0].title}” is ${dueWording(tasks[0])}.`
      : tasks
          .slice(0, 3)
          .map((t) => `${t.title}: ${dueWording(t)}`)
          .join("\n") + (tasks.length > 3 ? `\n…and ${tasks.length - 3} more` : "");
  const title = tasks.length === 1 ? "Task deadline" : `${tasks.length} tasks near their deadline`;
  const sent = await osNotify(title, body);
  if (!sent || document.hasFocus()) toast(tasks.length === 1 ? body : title);
}

/** Checks every minute, and whenever the tasks change. Mount once. */
export function useDeadlineAlerts() {
  const tasks = useTasks().data;
  const [{ enabled, leadDays, leadMinutes }] = useAlertPrefs();

  useEffect(() => {
    if (!enabled || !tasks) return;
    const check = () => {
      const seen = seenToday();
      const timed = seenTimed();
      const fresh: Task[] = [];
      const snoozed = loadSnooze();
      for (const t of dueSoon(tasks, { leadDays, leadMinutes })) {
        if ((snoozed[t.id] ?? 0) > Date.now()) continue;
        if (t.due_time) {
          const stage = isLate(t) ? "due" : "lead";
          // The lead stage is per lead time, so a task first announced inside a
          // 60-minute window still alerts again when the setting is 5 minutes.
          const at = `${t.id}:${t.due}T${t.due_time}`;
          const key = stage === "due" ? `${at}:due` : `${at}:lead${leadMinutes}`;
          // A task that is already late is announced once, not twice.
          if (timed.has(key)) continue;
          timed.add(key);
          if (stage === "due") timed.add(`${at}:lead${leadMinutes}`);
          fresh.push(t);
        } else {
          const key = `${t.id}:${t.due}`;
          if (seen.has(key)) continue;
          seen.add(key);
          fresh.push(t);
        }
      }
      if (fresh.length === 0) return;
      saveSeen(seen);
      saveTimed(timed);
      void announce(fresh);
    };
    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [tasks, enabled, leadDays, leadMinutes]);
}
