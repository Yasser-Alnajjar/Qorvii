import { useEffect, useState } from "react";
import { Outlet } from "react-router";
import { listen } from "@tauri-apps/api/event";
import { Sidebar } from "./Sidebar";
import { SearchPalette } from "./search/SearchPalette";
import { dismissToast, useToast } from "../lib/toast";
import { modKey, openSearch, toggleSearch } from "../lib/search";
import { useRoots, useWorkspaces } from "../lib/queries";
import { ContextMenuHost } from "./ContextMenu";
import { useDeadlineAlerts } from "../lib/deadlines";
import { Welcome, WELCOMED_KEY } from "./Welcome";

export function Shell() {
  useDeadlineAlerts();
  // ⌘K on macOS, Ctrl+K elsewhere, from anywhere in the window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && modKey(e) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        toggleSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The global shortcut, pressed in another app, brings the window forward.
  useEffect(() => {
    const stop = listen("app://open-search", () => openSearch()).catch(() => undefined);
    return () => {
      void stop.then((un) => un?.());
    };
  }, []);

  // First launch: nothing added yet and the welcome not dismissed.
  const roots = useRoots();
  const workspaces = useWorkspaces();
  const [welcomed, setWelcomed] = useState(() => localStorage.getItem(WELCOMED_KEY) === "1");
  const firstRun =
    !welcomed && roots.data?.length === 0 && workspaces.data?.length === 0;
  const dismissWelcome = () => {
    localStorage.setItem(WELCOMED_KEY, "1");
    setWelcomed(true);
  };

  return (
    <div className="shell">
      <Sidebar />
      <main className="content">
        {firstRun ? <Welcome onDone={dismissWelcome} /> : <Outlet />}
      </main>
      <SearchPalette />
      <ToastHost />
      <ContextMenuHost />
    </div>
  );
}

function ToastHost() {
  const t = useToast();
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {t && (
        <button key={t.id} className={t.error ? "toast error" : "toast"} onClick={dismissToast}>
          {t.text}
        </button>
      )}
    </div>
  );
}
