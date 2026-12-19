import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { RunStatus, Script, Task } from "../lib/api";
import { usePins } from "../lib/files";
import { formatDueAt } from "../lib/dates";
import { isLate } from "../lib/deadlines";
import { formatBytes, parseSqlTime, plural, timeAgo } from "../lib/format";
import { useRoots, useWorkspaces } from "../lib/queries";
import { useScripts } from "../lib/scripts";
import { compareTasks, PRIORITY_LABELS, STATUS_LABELS, useCreateTask, useTasks } from "../lib/tasks";
import { MOD, openSearch } from "../lib/search";
import { runTourFlow, startTour, useTourDone, useTourOpen } from "../lib/tour";
import { toast } from "../lib/toast";
import { FolderPlusIcon, NoteIcon, PlusIcon, SearchIcon } from "../components/icons";

import { t, locale } from "../i18n";
import { PageTitle } from "../components/PageTitle";
function greeting(h = new Date().getHours()) {
  if (h < 12) return t("Good morning");
  if (h < 18) return t("Good afternoon");
  return t("Good evening");
}

/** Today as `YYYY-MM-DD` in local time, to compare with task due dates. */
function todayKey(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatDue(due: string, today: string, time: string | null) {
  if (time) return formatDueAt(due, time);
  if (due === today) return t("Today");
  const d = new Date(`${due}T00:00:00`);
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

const RUN_LABELS: Record<RunStatus, string> = {
  running: t("Running"),
  ok: t("Succeeded"),
  failed: t("Failed"),
  stopped: t("Stopped"),
  timeout: t("Timed out"),
  error: t("Error"),
  interrupted: t("Interrupted"),
};

/** Offers the tour on Home until the person has gone through it to the end. */
function GettingStarted() {
  const done = useTourDone();
  const showing = useTourOpen();
  if (done || showing) return null;
  return (
    <section className="card home-getting-started" aria-labelledby="home-getting-started-title">
      <div>
        <h2 id="home-getting-started-title">{t("Getting started")}</h2>
        <p className="card-intro">
          {t("A short tour of the window, step by step: adding a folder, workspaces, search, tasks and notes.")}</p>
      </div>
      <button className="btn primary" onClick={startTour}>
        {t("Start the tour")}</button>
    </section>
  );
}

/** An overview (what's open, what's indexed, what ran lately), with quick ways to add. */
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
        <PageTitle>{greeting()}</PageTitle>
        <p>
          {new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}
        </p>
      </header>

      <div className="page-body home">
        <GettingStarted />
        <QuickActions />

        <dl className="home-stats">
          <Stat label={t("Open tasks")} value={open.length} note={overdue ? t("{overdue} overdue", { overdue }) : undefined} warn={!!overdue} />
          <Stat label={t("Workspaces")} value={active.length} note={workspaces.length > active.length ? t("{v} archived", { v: workspaces.length - active.length }) : undefined} />
          <Stat label={t("Folders")} value={roots.length} note={offline ? t("{offline} offline", { offline }) : undefined} warn={!!offline} />
          <Stat label={t("Files indexed")} value={files} note={formatBytes(size)} />
          <Stat label={t("Pinned")} value={pins.length} />
          <Stat label={t("Scripts")} value={scripts.length} />
        </dl>

        <div className="home-grid">
          <section className="card home-card">
            <div className="home-card-head">
              <h2>{t("Up next")}</h2>
              <Link to="/tasks" className="home-more">
                {t("All tasks")}</Link>
            </div>
            <p className="home-sub">
              {t("{inProgress} in progress · {dueToday} due today · {overdue} overdue", { inProgress, dueToday, overdue })}</p>
            {upNext.length ? (
              <ul className="home-list">
                {upNext.map((t) => (
                  <TaskLine key={t.id} task={t} today={today} wsColor={t.workspace_id ? wsById.get(t.workspace_id)?.color : null} />
                ))}
              </ul>
            ) : (
              <p className="home-empty">{t("Nothing open. Enjoy the quiet.")}</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>{t("Workspaces")}</h2>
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
              <p className="home-empty">{t("No workspaces yet.")}</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>{t("Folders")}</h2>
            </div>
            {roots.length ? (
              <ul className="home-list">
                {roots.map((r) => (
                  <li key={r.id}>
                    <Link to={`/folders/${r.id}`} className="home-row">
                      <span className={r.online ? "home-status ok" : "home-status off"} title={r.online ? t("Online") : t("Offline")} />
                      <span className="home-row-main">
                        <span className="ellipsis">{r.name}</span>
                        <span className="home-row-path mono ellipsis">{r.display_path}</span>
                      </span>
                      <span className="home-row-meta stack">
                        <span>
                          {plural(r.file_count, "file")} · {formatBytes(r.total_size)}
                        </span>
                        <span>{r.last_scan_at ? t("Scanned {last_scan_at}", { last_scan_at: timeAgo(r.last_scan_at) }) : t("Not scanned yet")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="home-empty">{t("No folders added yet.")}</p>
            )}
          </section>

          <section className="card home-card">
            <div className="home-card-head">
              <h2>{t("Recent runs")}</h2>
              <Link to="/scripts" className="home-more">
                {t("Script library")}</Link>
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
              <p className="home-empty">{t("No scripts have run yet.")}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Add a task without leaving Home, or start a note, a folder or a search. */
function QuickActions() {
  const navigate = useNavigate();
  const create = useCreateTask();
  const [title, setTitle] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      { title, priority: 2, workspace_id: null, due: null, due_time: null },
      {
        onSuccess: () => {
          setTitle("");
          toast(t("Task added"));
        },
        onError: (err) => toast(err.message, { error: true }),
      },
    );
  }

  return (
    <div className="home-actions">
      <form className="home-quick-task" onSubmit={submit}>
        <PlusIcon size={16} className="muted" />
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("Add a task, press Enter")}
          aria-label={t("New task")}
          maxLength={300}
        />
      </form>
      <button className="btn" onClick={() => navigate("/notes", { state: { newNote: true } })}>
        <NoteIcon size={15} /> {t("New note")}
      </button>
      <button className="btn" onClick={() => void runTourFlow("add-folder")}>
        <FolderPlusIcon size={15} /> {t("Add folder")}
      </button>
      <button className="btn" onClick={openSearch} title={t("Search everything")}>
        <SearchIcon size={15} /> {t("Search")} <kbd>{MOD}K</kbd>
      </button>
    </div>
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
