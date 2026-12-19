import { useEffect, useState } from "react";
import { Outlet } from "react-router";
import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { Sidebar } from "./Sidebar";
import { SearchPalette } from "./search/SearchPalette";
import { dismissToast, useToast } from "../lib/toast";
import { modKey, openSearch, toggleSearch } from "../lib/search";
import { queryKeys, useRoots, useWorkspaces } from "../lib/queries";
import { UndoBar } from "./organize/UndoBar";
import { ContextMenuHost } from "./ContextMenu";
import { useDeadlineAlerts } from "../lib/deadlines";
import { Welcome, WELCOMED_KEY } from "./Welcome";
import { goBack, goForward } from "../lib/navHistory";
import { Tour } from "./tour/Tour";
import { startTour, tourSeen } from "../lib/tour";

export function Shell() {
  useDeadlineAlerts();
  // ⌘K on macOS, Ctrl+K elsewhere, from anywhere in the window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && modKey(e) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        toggleSearch();
      } else if ((e.key === "[" || e.key === "]") && modKey(e) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (e.key === "[") goBack();
        else goForward();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Something else (an AI tool through the MCP server) can add notes and
  // tasks while the window is in the background, so look again on return.
  // Only the lists: an open note keeps what is being typed in it.
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: [...queryKeys.notes, "list"] });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      // Sync brings workspaces from your other devices too.
      void qc.invalidateQueries({ queryKey: queryKeys.workspaces });
    };
    window.addEventListener("focus", refresh);
    // The backend notices another process writing to the database, or sync
    // bringing changes from another device, and says so, so the lists update
    // while the window is open and in front.
    const stop = listen("db://external-change", refresh).catch(() => undefined);
    return () => {
      window.removeEventListener("focus", refresh);
      void stop.then((un) => un?.());
    };
  }, [qc]);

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
    // Right after the welcome, walk a new user through the window.
    if (!tourSeen()) startTour();
  };

  return (
    <div className="shell">
      <Sidebar />
      <main className="content">
        {firstRun ? <Welcome onDone={dismissWelcome} /> : <Outlet />}
      </main>
      <SearchPalette />
      <UndoBar />
      <ToastHost />
      <ContextMenuHost />
      <Tour />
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
