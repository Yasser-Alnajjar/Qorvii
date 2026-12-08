import { useEffect, useState } from "react";
import { api, type AppInfo } from "./lib/api";
import { sections, type SectionId } from "./features/sections";
import "./App.css";

function App() {
  const [active, setActive] = useState<SectionId>("workspaces");
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.appInfo().then(setInfo).catch((e) => setError(String(e)));
  }, []);

  const section = sections.find((s) => s.id === active)!;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Qorvii</div>
        <nav>
          {sections.map((s) => (
            <button
              key={s.id}
              className={s.id === active ? "nav active" : "nav"}
              onClick={() => setActive(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <footer className="status">
          {error ? (
            <span className="err">{error}</span>
          ) : info ? (
            <span title={info.db_path}>
              v{info.version} · schema {info.schema_version}
            </span>
          ) : (
            "…"
          )}
        </footer>
      </aside>
      <main className="content">
        <h1>{section.label}</h1>
        <p className="muted">Phase {section.phase}. Not built yet.</p>
      </main>
    </div>
  );
}

export default App;
