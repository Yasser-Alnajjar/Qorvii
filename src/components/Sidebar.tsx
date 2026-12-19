import { NavLink } from "react-router";
import { Logo } from "./Logo";
import { WorkspaceNav } from "./WorkspaceNav";
import { FolderNav } from "./FolderNav";
import { useAppInfo, useMcpStatus } from "../lib/queries";
import { usePins } from "../lib/files";
import { useOpenTaskCount } from "../lib/tasks";
import { useScripts } from "../lib/scripts";
import { useNotes } from "../lib/notes";
import { useThemePref, type ThemePref } from "../app/theme";
import { MOD, isMac, openSearch } from "../lib/search";
import { goBack, goForward, useNavHistory } from "../lib/navHistory";
import {
  CodeIcon,
  BackIcon,
  ForwardIcon,
  GearIcon,
  HomeIcon,
  MonitorIcon,
  MoonIcon,
  NoteIcon,
  PinIcon,
  SearchIcon,
  SunIcon,
  TasksIcon,
} from "./icons";

import { t } from "../i18n";
const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item active" : "nav-item";

export function Sidebar() {
  const pins = usePins();
  const openTasks = useOpenTaskCount();
  const scripts = useScripts();
  const notes = useNotes();
  const { canBack, canForward } = useNavHistory();
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo />
        <span className="brand-name">{t("Qorvii")}</span>
        <div className="history-nav" role="group" aria-label={t("Page history")}>
          <button className="history-btn" onClick={goBack} disabled={!canBack} aria-label={t("Back")} title={t("Back ({MOD}[)", { MOD })}>
            <BackIcon size={16} />
          </button>
          <button
            className="history-btn"
            onClick={goForward}
            disabled={!canForward}
            aria-label={t("Forward")}
            title={t("Forward ({MOD}])", { MOD })}
          >
            <ForwardIcon size={16} />
          </button>
        </div>
      </div>

      <button className="search-button" onClick={openSearch} data-tour="search">
        <SearchIcon />
        {t("Search everything")}<kbd>{isMac ? "⌘K" : t("Ctrl K")}</kbd>
      </button>

      <nav className="nav-group" aria-label={t("Main")} style={{ marginTop: -8 }}>
        <NavLink to="/" end className={navClass} style={{ fontWeight: 500 }} data-tour="home">
          <HomeIcon />
          {t("Home")}</NavLink>
        <NavLink to="/tasks" className={navClass} style={{ fontWeight: 500 }} data-tour="tasks">
          <TasksIcon />
          {t("Tasks")}{!!openTasks && <span className="count">{openTasks}</span>}
        </NavLink>
        <NavLink to="/notes" className={navClass} style={{ fontWeight: 500 }} data-tour="notes">
          <NoteIcon />
          {t("Notes")}{!!notes.data?.length && <span className="count">{notes.data.length}</span>}
        </NavLink>
      </nav>
      <WorkspaceNav />
      <FolderNav />

      <section className="nav-group" aria-labelledby="nav-global" data-tour="global">
        <div className="nav-group-title" id="nav-global">
          {t("Global")}</div>
        <NavLink to="/pinned" className={navClass}>
          <PinIcon />
          {t("Pinned")}{!!pins.data?.length && (
            <span className="count">{pins.data.length}</span>
          )}
        </NavLink>
        <NavLink to="/scripts" className={navClass}>
          <CodeIcon />
          {t("Script library")}{!!scripts.data?.length && (
            <span className="count">{scripts.data.length}</span>
          )}
        </NavLink>
      </section>

      <div className="sidebar-footer">
        <NavLink to="/settings" className={navClass} data-tour="settings">
          <GearIcon />
          {t("Settings")}</NavLink>
        <McpStatus />
        <StatusLine />
      </div>
    </aside>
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
          {t("Backend unavailable")}</span>
      ) : info.data ? (
        <span title={info.data.db_path}>
          {t("v{version} · schema {schema_version}", { version: info.data.version, schema_version: info.data.schema_version })}</span>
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
      : (readOnly ? t("{n} connected · read only") : t("{n} connected")).replace(
          "{n}",
          n === 1 ? t("1 AI tool") : t("{n} AI tools", { n }),
        );
  return (
    <NavLink
      to="/settings"
      className="mcp-status"
      title={n === 0 ? t("AI tools connect through MCP. Set one up in Settings.") : t("An AI tool is using Qorvii's MCP server")}
    >
      <span className={n > 0 ? "mcp-dot on" : "mcp-dot"} aria-hidden="true" />
      <span role="status">{text}</span>
    </NavLink>
  );
}
