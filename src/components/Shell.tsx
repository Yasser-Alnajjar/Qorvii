import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { listen } from "@tauri-apps/api/event";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sidebar } from "./Sidebar";
import { SearchPalette } from "./search/SearchPalette";
import { dismissToast, useToast } from "../lib/toast";
import { modKey, openSearch, toggleSearch } from "../lib/search";
import { api } from "../lib/api";
import { queryKeys, useWorkspaces } from "../lib/queries";
import { UndoBar } from "./organize/UndoBar";
import { ContextMenuHost } from "./ContextMenu";
import { useDeadlineAlerts } from "../lib/deadlines";
import { Welcome } from "./Welcome";
import { goBack, goForward } from "../lib/navHistory";
import { Tour } from "./tour/Tour";
import {
  loadTour,
  markTourSeen,
  startTour,
  useTourOpen,
  useTourSeen,
} from "../lib/tour";

export function Shell() {
  useDeadlineAlerts();
  // ⌘K on macOS, Ctrl+K elsewhere, from anywhere in the window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === "k" &&
        modKey(e) &&
        !e.shiftKey &&
        !e.altKey
      ) {
        e.preventDefault();
        toggleSearch();
      } else if (
        (e.key === "[" || e.key === "]") &&
        modKey(e) &&
        !e.shiftKey &&
        !e.altKey
      ) {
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
    const stop = listen("app://open-search", () => openSearch()).catch(
      () => undefined,
    );
    return () => {
      void stop.then((un) => un?.());
    };
  }, []);

  const workspaces = useWorkspaces();

  // A new person is walked through the window as soon as the app opens. New
  // means nothing is set up yet; anyone who already has a workspace used the
  // app before (an update, not a first install), so they are not shown it.
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: api.settingsGet,
  });
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || !workspaces.data || !settings.data) return;
    decided.current = true;
    loadTour(settings.data);
    if (settings.data.tour_seen) return;
    if (workspaces.data.length === 0) startTour();
    else markTourSeen();
  }, [workspaces.data, settings.data]);

  // No workspace left after the tour (or the last one was deleted): the welcome
  // makes one. On a first run the tour comes first and makes the workspace
  // itself, so the welcome stays away until the tour has been shown; it would
  // otherwise sit behind the tour and take over the window. Once started it
  // stays up through its second step.
  const touring = useTourOpen();
  const seenTour = useTourSeen();
  const [welcoming, setWelcoming] = useState(false);
  if (workspaces.data?.length === 0 && seenTour && !welcoming && !touring)
    setWelcoming(true);
  const dismissWelcome = () => setWelcoming(false);
  // Settings don't belong to a workspace, so they open without one: this is
  // where a backup is restored, which is how an empty app gets its data back.
  const { pathname } = useLocation();
  const needsWorkspace = !pathname.startsWith("/settings");

  return (
    <div className="shell">
      <Sidebar />
      <main className="content">
        {welcoming && needsWorkspace ? (
          <Welcome onDone={dismissWelcome} />
        ) : (
          <Outlet />
        )}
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
        <button
          key={t.id}
          className={t.error ? "toast error" : "toast"}
          onClick={dismissToast}
        >
          {t.text}
        </button>
      )}
    </div>
  );
}
