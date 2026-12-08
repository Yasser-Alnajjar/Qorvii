import { Outlet } from "react-router";
import { Sidebar } from "./Sidebar";
import { dismissToast, useToast } from "../lib/toast";

export function Shell() {
  return (
    <div className="shell">
      <Sidebar />
      <main className="content">
        <Outlet />
      </main>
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
