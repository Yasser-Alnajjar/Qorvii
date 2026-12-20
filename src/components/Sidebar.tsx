import { NavLink } from "react-router";
import { Logo } from "./Logo";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";
import { FolderNav } from "./FolderNav";
import { NotificationBell } from "./NotificationBell";
import type { Workspace } from "../lib/api";
import { useAppInfo, useMcpStatus } from "../lib/queries";
import { useCurrentWorkspace } from "../lib/currentWorkspace";
import { useTasks } from "../lib/tasks";
import { useNotes } from "../lib/notes";
import { useThemePref, type ThemePref } from "../app/theme";
import { isMac, openSearch } from "../lib/search";
import {
  CodeIcon,
  FolderIcon,
  EyeOffIcon,
  GearIcon,
  HomeIcon,
  LockIcon,
  MonitorIcon,
  MoonIcon,
  NoteIcon,
  SearchIcon,
  SparkleIcon,
  SunIcon,
  TasksIcon,
} from "./icons";

import { t, tc } from "../i18n";
const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item active" : "nav-item";

export function Sidebar() {
  const ws = useCurrentWorkspace();
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo />
        <span className="brand-name">{t("Qorvii")}</span>
        <NotificationBell />
      </div>

      <button className="search-button" onClick={openSearch} data-tour="search">
        <SearchIcon />
        {t("Search everything")}
        <kbd>{isMac ? "⌘K" : t("Ctrl K")}</kbd>
      </button>

      <WorkspaceSwitcher />
      {ws && <WorkspaceSections ws={ws} />}
      {ws && <FolderNav ws={ws} />}

      <div className="sidebar-footer">
        <NavLink to="/settings" className={navClass} data-tour="settings">
          <GearIcon />
          {t("Settings")}
        </NavLink>
        <McpStatus />
        <StatusLine />
      </div>
    </aside>
  );
}

/** What the workspace holds: the same sections as its page, one click away. */
function WorkspaceSections({ ws }: { ws: Workspace }) {
  const openTasks = (useTasks().data ?? []).filter(
    (x) => x.workspace_id === ws.id && x.status !== "done",
  ).length;
  const notes = (useNotes().data ?? []).filter(
    (n) => n.workspace_id === ws.id,
  ).length;
  const base = `/workspaces/${ws.id}`;
  return (
    <nav className="nav-group" aria-label={t("Workspace sections")}>
      <NavLink
        to={base}
        end
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="home"
      >
        <HomeIcon />
        {t("Overview")}
      </NavLink>
      <NavLink
        to={`${base}/tasks`}
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="tasks"
      >
        <TasksIcon />
        {t("Tasks")}
        {!!openTasks && <span className="count">{openTasks}</span>}
      </NavLink>
      <NavLink
        to={`${base}/notes`}
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="notes"
      >
        <NoteIcon />
        {t("Notes")}
        {!!notes && <span className="count">{notes}</span>}
      </NavLink>
      <NavLink
        to={`${base}/files`}
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="files"
      >
        <FolderIcon />
        {t("Files")}
        {ws.file_count > 0 && (
          <span className="count">{ws.file_count.toLocaleString()}</span>
        )}
      </NavLink>
      <NavLink
        to={`${base}/scripts`}
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="scripts"
      >
        <CodeIcon />
        {t("Scripts")}
        {ws.script_count > 0 && (
          <span className="count">{ws.script_count}</span>
        )}
      </NavLink>
      <NavLink
        to={`${base}/organize`}
        className={navClass}
        style={{ fontWeight: 500 }}
        data-tour="organize"
      >
        <SparkleIcon />
        {t("Organize")}
      </NavLink>
      <NavLink
        to={`${base}/env`}
        className={navClass}
        style={{ fontWeight: 500 }}
      >
        <LockIcon />
        {t("Env")}
        {ws.env.length > 0 && <span className="count">{ws.env.length}</span>}
      </NavLink>
      <NavLink
        to={`${base}/ignore`}
        className={navClass}
        style={{ fontWeight: 500 }}
      >
        <EyeOffIcon />
        {tc("tab", "Ignore")}
        {ws.ignore.length > 0 && (
          <span className="count">{ws.ignore.length}</span>
        )}
      </NavLink>
    </nav>
  );
}

const themeOptions: {
  value: ThemePref;
  label: string;
  Icon: typeof SunIcon;
}[] = [
  { value: "light", label: t("Light theme"), Icon: SunIcon },
  { value: "system", label: t("System theme"), Icon: MonitorIcon },
  { value: "dark", label: t("Dark theme"), Icon: MoonIcon },
];

function StatusLine() {
  const info = useAppInfo();
  const [theme, setTheme] = useThemePref();

  return (
    <div className="status-line">
      {info.isError ? (
        <span className="err" title={info.error.message}>
          {t("Backend unavailable")}
        </span>
      ) : info.data ? (
        <span title={info.data.db_path}>
          {t("v{version} · schema {schema_version}", {
            version: info.data.version,
            schema_version: info.data.schema_version,
          })}
        </span>
      ) : (
        <span>…</span>
      )}
      <div className="theme-switch" role="group" aria-label={t("Theme")}>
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

/** Whether an AI tool is connected to Qorvii's MCP server right now. */
function McpStatus() {
  const status = useMcpStatus();
  const clients = status.data ?? [];
  // Unknown (still loading, or the backend can't say) shows nothing rather than "none".
  if (!status.data) return null;
  const n = clients.length;
  const readOnly = n > 0 && clients.every((c) => c.read_only);
  const text =
    n === 0
      ? t("No AI tool connected")
      : (readOnly
          ? t("{n} connected · read only")
          : t("{n} connected")
        ).replace("{n}", n === 1 ? t("1 AI tool") : t("{n} AI tools", { n }));
  return (
    <NavLink
      to="/settings"
      className="mcp-status"
      title={
        n === 0
          ? t("AI tools connect through MCP. Set one up in Settings.")
          : t("An AI tool is using Qorvii's MCP server")
      }
    >
      <span className={n > 0 ? "mcp-dot on" : "mcp-dot"} aria-hidden="true" />
      <span role="status">{text}</span>
    </NavLink>
  );
}
