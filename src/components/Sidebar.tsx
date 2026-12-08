import { NavLink } from "react-router";
import { useAppInfo } from "../lib/queries";
import { useThemePref, type ThemePref } from "../app/theme";
import {
  CodeIcon,
  FolderPlusIcon,
  MonitorIcon,
  MoonIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
  TasksIcon,
} from "./icons";

const isMac = navigator.userAgent.includes("Mac");

const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item active" : "nav-item";

export function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">Q</div>
        <span className="brand-name">Qorvii</span>
      </div>

      {/* The ⌘K palette arrives in M4; for now the button opens the Search page. */}
      <NavLink to="/search" className="search-button" style={{ textDecoration: "none" }}>
        <SearchIcon />
        Search everything
        <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </NavLink>

      <NavLink to="/tasks" className={navClass} style={{ marginTop: -8, fontWeight: 500 }}>
        <TasksIcon />
        Tasks
      </NavLink>

      <section className="nav-group" aria-labelledby="nav-workspaces">
        <div className="nav-group-title" id="nav-workspaces">
          Workspaces
          <button className="icon-button" aria-label="New workspace" disabled title="Coming in M1">
            <PlusIcon />
          </button>
        </div>
        <p className="nav-empty">No workspaces yet</p>
      </section>

      <section className="nav-group" aria-labelledby="nav-global">
        <div className="nav-group-title" id="nav-global">
          Global
        </div>
        <NavLink to="/pinned" className={navClass}>
          <PinIcon />
          Pinned
        </NavLink>
        <NavLink to="/scripts" className={navClass}>
          <CodeIcon />
          Script library
        </NavLink>
      </section>

      <div className="sidebar-footer">
        <section className="nav-group" aria-labelledby="nav-folders">
          <div className="nav-group-title" id="nav-folders">
            Folders
            <button className="icon-button" aria-label="Add folder" disabled title="Coming in M2">
              <FolderPlusIcon />
            </button>
          </div>
          <p className="nav-empty">No folders yet</p>
        </section>
        <StatusLine />
      </div>
    </aside>
  );
}

const themeOptions: { value: ThemePref; label: string; Icon: typeof SunIcon }[] = [
  { value: "light", label: "Light theme", Icon: SunIcon },
  { value: "system", label: "System theme", Icon: MonitorIcon },
  { value: "dark", label: "Dark theme", Icon: MoonIcon },
];

function StatusLine() {
  const info = useAppInfo();
  const [theme, setTheme] = useThemePref();

  return (
    <div className="status-line">
      {info.isError ? (
        <span className="err" title={info.error.message}>
          Backend unavailable
        </span>
      ) : info.data ? (
        <span title={info.data.db_path}>
          v{info.data.version} · schema {info.data.schema_version}
        </span>
      ) : (
        <span>…</span>
      )}
      <div className="theme-switch" role="group" aria-label="Theme">
        {themeOptions.map(({ value, label, Icon }) => (
          <button
            key={value}
            aria-label={label}
            title={label}
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
          >
            <Icon size={13} />
          </button>
        ))}
      </div>
    </div>
  );
}
