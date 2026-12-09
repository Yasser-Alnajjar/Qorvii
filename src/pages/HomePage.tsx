import { Link } from "react-router";
import type { RunStatus, Script, Task } from "../lib/api";
import { usePins } from "../lib/files";
import { formatDueAt } from "../lib/dates";
import { isLate } from "../lib/deadlines";
import { formatBytes, parseSqlTime, plural, timeAgo } from "../lib/format";
import { useRoots, useWorkspaces } from "../lib/queries";
import { useScripts } from "../lib/scripts";
import { compareTasks, PRIORITY_LABELS, STATUS_LABELS, useTasks } from "../lib/tasks";

function greeting(h = new Date().getHours()) {
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** Today as `YYYY-MM-DD` in local time, to compare with task due dates. */
function todayKey(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatDue(due: string, today: string, time: string | null) {
  if (time) return formatDueAt(due, time);
  if (due === today) return "Today";
  const d = new Date(`${due}T00:00:00`);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const RUN_LABELS: Record<RunStatus, string> = {
  running: "Running",
  ok: "Succeeded",
  failed: "Failed",
  stopped: "Stopped",
  timeout: "Timed out",
  error: "Error",
  interrupted: "Interrupted",
};

/** A read-only overview: what's open, what's indexed, what ran lately. */
export function HomePage() {
  const tasks = useTasks().data ?? [];
  const workspaces = useWorkspaces().data ?? [];
  const roots = useRoots().data ?? [];
  const scripts = useScripts().data ?? [];
  const pins = usePins().data ?? [];

  const today = todayKey();
  const open = tasks.filter((t) => t.status !== "done");
  const inProgress = open.filter((t) => t.status === "in_progress").length;
  const overdue = open.filter((t) => isLate(t)).length;
  const dueToday = open.filter((t) => t.due === today).length;
  const upNext = [...open].sort(compareTasks).slice(0, 6);

  const active = workspaces.filter((w) => !w.archived);
  const files = roots.reduce((n, r) => n + r.file_count, 0);
  const size = roots.reduce((n, r) => n + r.total_size, 0);
  const offline = roots.filter((r) => !r.online).length;

  const recentRuns = scripts
    .filter((s): s is Script & { last_run: NonNullable<Script["last_run"]> } => !!s.last_run)
    .sort((a, b) => parseSqlTime(b.last_run.started_at).getTime() - parseSqlTime(a.last_run.started_at).getTime())
    .slice(0, 5);

  const wsById = new Map(workspaces.map((w) => [w.id, w]));

  return (
    <>
      <header className="page-header">
        <h1>{greeting()}</h1>
        <p>
          {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </p>
      </header>

      <div className="page-body home">
        <dl className="home-stats">
          <Stat label="Open tasks" value={open.length} note={overdue ? `${overdue} overdue` : undefined} warn={!!overdue} />
          <Stat label="Workspaces" value={active.length} note={workspaces.length > active.length ? `${workspaces.length - active.length} archived` : undefined} />
          <Stat label="Folders" value={roots.length} note={offline ? `${offline} offline` : undefined} warn={!!offline} />
          <Stat label="Files indexed" value={files} note={formatBytes(size)} />
          <Stat label="Pinned" value={pins.length} />
          <Stat label="Scripts" value={scripts.length} />
        </dl>

        <div className="home-grid">
          <section className="card home-card">
            <div className="home-card-head">
              <h2>Up next</h2>
              <Link to="/tasks" className="home-more">
                All tasks
              </Link>
            </div>
            <p className="home-sub">
              {inProgress} in progress · {dueToday} due today · {overdue} overdue
            </p>
            {upNext.length ? (
              <ul className="home-list">
                {upNext.map((t) => (
                  <TaskLine key={t.id} task={t} today={today} wsColor={t.workspace_id ? wsById.get(t.workspace_id)?.color : null} />
                ))}
              </ul>
            ) : (
              <p className="home-empty">Nothing open. Enjoy the quiet.</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>Workspaces</h2>
            </div>
            {active.length ? (
              <ul className="home-list">
                {active.map((w) => (
                  <li key={w.id}>
                    <Link to={`/workspaces/${w.id}`} className="home-row">
                      <span className="ws-dot" style={{ background: w.color ?? "var(--muted)" }} />
                      <span className="home-row-main ellipsis">{w.name}</span>
                      <span className="home-row-meta">
                        {plural(w.file_count, "file")} · {plural(w.script_count, "script")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="home-empty">No workspaces yet.</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>Folders</h2>
            </div>
            {roots.length ? (
              <ul className="home-list">
                {roots.map((r) => (
                  <li key={r.id}>
                    <Link to={`/folders/${r.id}`} className="home-row">
                      <span className={r.online ? "home-status ok" : "home-status off"} title={r.online ? "Online" : "Offline"} />
                      <span className="home-row-main">
                        <span className="ellipsis">{r.name}</span>
                        <span className="home-row-path mono ellipsis">{r.display_path}</span>
                      </span>
                      <span className="home-row-meta stack">
                        <span>
                          {plural(r.file_count, "file")} · {formatBytes(r.total_size)}
                        </span>
                        <span>{r.last_scan_at ? `Scanned ${timeAgo(r.last_scan_at)}` : "Not scanned yet"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="home-empty">No folders added yet.</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>Recent runs</h2>
              <Link to="/scripts" className="home-more">
                Script library
              </Link>
            </div>
            {recentRuns.length ? (
              <ul className="home-list">
                {recentRuns.map((s) => (
                  <li key={s.id} className="home-row static">
                    <span className={`home-status run-${s.last_run.status}`} title={RUN_LABELS[s.last_run.status]} />
                    <span className="home-row-main ellipsis">{s.name}</span>
                    <span className="home-row-meta">
                      {RUN_LABELS[s.last_run.status]} · {timeAgo(s.last_run.started_at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="home-empty">No scripts have run yet.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, note, warn }: { label: string; value: number; note?: string; warn?: boolean }) {
  return (
    <div className="home-stat">
      <dt>{label}</dt>
      <dd>{value.toLocaleString()}</dd>
      {note && <span className={warn ? "home-stat-note warn" : "home-stat-note"}>{note}</span>}
    </div>
  );
}

function TaskLine({ task: t, today, wsColor }: { task: Task; today: string; wsColor: string | null | undefined }) {
  const late = isLate(t);
  return (
    <li className="home-row static">
      <span className={`home-task-dot ${t.status}`} title={STATUS_LABELS[t.status]} />
      <span className="home-row-main ellipsis">{t.title}</span>
      <span className="home-row-meta">
        {wsColor !== undefined && wsColor !== null && <span className="ws-dot" style={{ background: wsColor }} />}
        <span className={`home-pri p${t.priority}`}>{PRIORITY_LABELS[t.priority]}</span>
        {t.due && <span className={late ? "home-due late" : "home-due"}>{formatDue(t.due, today, t.due_time)}</span>}
      </span>
    </li>
  );
}
