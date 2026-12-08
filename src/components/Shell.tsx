import { useEffect } from "react";
import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar";
import { SearchPalette } from "./search/SearchPalette";
import { dismissToast, useToast } from "../lib/toast";
import { modKey, toggleSearch } from "../lib/search";

export function Shell() {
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

  return (
    <div className="shell">
      <Sidebar />
      <main className="content">
        <Outlet />
      </main>
      <SearchPalette />
      <ToastHost />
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
