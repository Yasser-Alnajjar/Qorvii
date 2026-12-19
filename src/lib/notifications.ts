// The notification center: a history of what the app told you, behind the bell
// in the sidebar. Kept in the web view's storage, like the deadline alerts, so
// it survives a restart. Toasts still show; this is where they can be found again.

import { useSyncExternalStore } from "react";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export type NotificationKind = "deadline" | "script" | "sync" | "update" | "error";

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body?: string;
  /** Route to open when clicked, such as "/tasks". */
  link?: string;
  /** Milliseconds since the epoch. */
  at: number;
  read: boolean;
};

const KEY = "qorvii.notifications";
const MAX = 100;
const KINDS: NotificationKind[] = ["deadline", "script", "sync", "update", "error"];
const listeners = new Set<() => void>();

function load(): AppNotification[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(v)) {
      return v.filter(
        (n) =>
          n &&
          typeof n.id === "string" &&
          typeof n.title === "string" &&
          typeof n.at === "number" &&
          KINDS.includes(n.kind),
      );
    }
  } catch {
    /* start empty */
  }
  return [];
}

let items = load();

function commit(next: AppNotification[]) {
  items = next.slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l());
}

// Another window of the app (or a reload) changed the list.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  items = load();
  listeners.forEach((l) => l());
});

/** Adds a notification to the top of the list, unread. */
export function notify(n: { kind: NotificationKind; title: string; body?: string; link?: string }) {
  const entry: AppNotification = {
    ...n,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    read: false,
  };
  commit([entry, ...items]);
}

export function markRead(id: string) {
  if (!items.some((n) => n.id === id && !n.read)) return;
  commit(items.map((n) => (n.id === id ? { ...n, read: true } : n)));
}

export function markAllRead() {
  if (!items.some((n) => !n.read)) return;
  commit(items.map((n) => (n.read ? n : { ...n, read: true })));
}

export function removeNotification(id: string) {
  commit(items.filter((n) => n.id !== id));
}

export function clearNotifications() {
  commit([]);
}

export function useNotifications() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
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

/** Shows a system notification. Resolves to whether it could. */
export async function osNotify(title: string, body: string) {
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
