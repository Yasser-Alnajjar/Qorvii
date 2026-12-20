import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Script, Workspace } from "../../lib/api";
import { CATEGORY_LABELS, useFacets, useLinkedFolders, usePins } from "../../lib/files";
import { openFile } from "../../lib/fileActions";
import { isLate } from "../../lib/deadlines";
import { parseSqlTime, plural, timeAgo } from "../../lib/format";
import { useNotes } from "../../lib/notes";
import { RUN_LABELS, todayKey } from "../../lib/overview";
import { useScripts } from "../../lib/scripts";
import { compareTasks, useCreateTask, useTasks } from "../../lib/tasks";
import { toast } from "../../lib/toast";
import { startTour, useTourDone, useTourOpen } from "../../lib/tour";
import { Stat, TaskLine } from "../../components/overview/OverviewParts";
import { DiagramIcon, NoteIcon, PinIcon, PlusIcon } from "../../components/icons";

import { t } from "../../i18n";

/** Offers the tour until the person has gone through it to the end. */
function GettingStarted() {
  const done = useTourDone();
  const showing = useTourOpen();
  if (done || showing) return null;
  return (
    <section className="card home-getting-started" aria-labelledby="home-getting-started-title">
      <div>
        <h2 id="home-getting-started-title">{t("Getting started")}</h2>
        <p className="card-intro">
          {t("A short tour of the window, step by step: workspaces, folders, search, tasks and notes.")}</p>
      </div>
      <button className="btn primary" onClick={startTour}>
        {t("Start the tour")}</button>
    </section>
  );
}

/** A workspace at a glance: its tasks, notes, files, folders and scripts. */
export function WorkspaceOverview({ ws }: { ws: Workspace }) {
  const navigate = useNavigate();
  const base = `/workspaces/${ws.id}`;
  const today = todayKey();

  const tasks = (useTasks().data ?? []).filter((x) => x.workspace_id === ws.id);
  const notes = (useNotes().data ?? []).filter((n) => n.workspace_id === ws.id);
  const pins = (usePins().data ?? []).filter((f) => f.workspace_id === ws.id);
  const scripts = useScripts(ws.id).data ?? [];
  const folders = useLinkedFolders(ws.id).data ?? [];
  const facets = useFacets({ workspace_id: ws.id }).data;

  const open = tasks.filter((x) => x.status !== "done");
  const done = tasks.length - open.length;
  const inProgress = open.filter((x) => x.status === "in_progress").length;
  const overdue = open.filter((x) => isLate(x)).length;
  const dueToday = open.filter((x) => x.due === today).length;
  const upNext = [...open].sort(compareTasks).slice(0, 6);

  const recentNotes = [...notes]
    .sort((a, b) => parseSqlTime(b.updated_at).getTime() - parseSqlTime(a.updated_at).getTime())
    .slice(0, 5);

  const recentRuns = scripts
    .filter((s): s is Script & { last_run: NonNullable<Script["last_run"]> } => !!s.last_run)
    .sort((a, b) => parseSqlTime(b.last_run.started_at).getTime() - parseSqlTime(a.last_run.started_at).getTime())
    .slice(0, 5);

  const categories = [...(facets?.categories ?? [])].filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
  const topCount = categories[0]?.count ?? 0;
  const missing = facets?.missing ?? 0;

  return (
    <div className="home ws-overview">
      <GettingStarted />
      <QuickTask ws={ws} />

      <dl className="home-stats">
        <Stat
          label={t("Open tasks")}
          value={open.length}
          note={overdue ? t("{overdue} overdue", { overdue }) : done ? t("{done} done", { done }) : undefined}
          warn={!!overdue}
        />
        <Stat label={t("Files")} value={ws.file_count} note={missing ? t("{missing} missing", { missing }) : undefined} warn={!!missing} />
        <Stat label={t("Folders")} value={ws.folder_count} />
        <Stat label={t("Notes")} value={notes.length} />
        <Stat label={t("Scripts")} value={ws.script_count} />
        <Stat label={t("Pinned")} value={pins.length} />
      </dl>

      <div className="home-grid">
        <section className="card home-card">
          <div className="home-card-head">
            <h2>{t("Up next")}</h2>
            <Link to={`${base}/tasks`} className="home-more">
              {t("All tasks")}</Link>
          </div>
          <p className="home-sub">
            {t("{inProgress} in progress · {dueToday} due today · {overdue} overdue", { inProgress, dueToday, overdue })}</p>
          {upNext.length ? (
            <ul className="home-list">
              {upNext.map((x) => (
                <TaskLine key={x.id} task={x} today={today} />
              ))}
            </ul>
          ) : (
            <p className="home-empty">{t("Nothing open. Enjoy the quiet.")}</p>
          )}
        </section>

        <section className="card home-card">
          <div className="home-card-head">
            <h2>{t("Recent notes")}</h2>
            <Link to={`${base}/notes`} className="home-more">
              {t("All notes")}</Link>
          </div>
          {recentNotes.length ? (
            <ul className="home-list">
              {recentNotes.map((n) => (
                <li key={n.id}>
                  <button
                    className="home-row ws-overview-btn"
                    onClick={() => navigate(`${base}/notes`, { state: { openNote: n.id } })}
                  >
                    {n.kind === "diagram" ? <DiagramIcon size={15} className="muted" /> : <NoteIcon size={15} className="muted" />}
                    <span className="home-row-main">
                      <span className="ellipsis">{n.title || t("Untitled")}</span>
                      {n.preview && <span className="home-row-path ellipsis">{n.preview}</span>}
                    </span>
                    <span className="home-row-meta">{timeAgo(n.updated_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="home-empty">{t("No notes in this workspace yet.")}</p>
          )}
        </section>

        <section className="card home-card">
          <div className="home-card-head">
            <h2>{t("Files by type")}</h2>
            <Link to={`${base}/files`} className="home-more">
              {t("All files")}</Link>
          </div>
          {categories.length ? (
            <ul className="ws-overview-bars">
              {categories.map((c) => (
                <li key={c.category}>
                  <span className="ws-overview-bar-label">{CATEGORY_LABELS[c.category]}</span>
                  <span className="ws-overview-bar-track">
                    <span className="ws-overview-bar-fill" style={{ width: `${(c.count / topCount) * 100}%` }} />
                  </span>
                  <span className="ws-overview-bar-count">{c.count.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="home-empty">{t("No files in this workspace yet. Link a folder to add some.")}</p>
          )}
        </section>

        <section className="card home-card">
          <div className="home-card-head">
            <h2>{t("Linked folders")}</h2>
            <Link to={`${base}/files`} className="home-more">
              {t("Files")}</Link>
          </div>
          {folders.length ? (
            <ul className="home-list">
              {folders.map((f) => (
                <li key={f.id}>
                  <Link to={`/folders/${f.root_id}`} className="home-row">
                    <span className="home-row-main">
                      <span className="home-row-path mono ellipsis">{f.display_path}</span>
                    </span>
                    <span className="home-row-meta">{plural(f.file_count, "file")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="home-empty">{t("No folders linked yet.")}</p>
          )}
        </section>

        {pins.length > 0 && (
          <section className="card home-card">
            <div className="home-card-head">
              <h2>{t("Pinned")}</h2>
            </div>
            <ul className="home-list">
              {pins.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <button className="home-row ws-overview-btn" onClick={() => void openFile(f)} title={f.path}>
                    <PinIcon size={14} className="muted" />
                    <span className="home-row-main">
                      <span className="ellipsis">{f.name}</span>
                      <span className="home-row-path mono ellipsis">{f.location}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card home-card">
          <div className="home-card-head">
            <h2>{t("Recent runs")}</h2>
            <Link to={`${base}/scripts`} className="home-more">
              {t("Scripts")}</Link>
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
  );
}

/** Add a task to this workspace in one line. */
function QuickTask({ ws }: { ws: Workspace }) {
  const create = useCreateTask();
  const [title, setTitle] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      { title, priority: 2, workspace_id: ws.id, due: null, due_time: null },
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
          placeholder={t("Add a task to {name}, press Enter", { name: ws.name })}
          aria-label={t("New task")}
          maxLength={300}
        />
      </form>
    </div>
  );
}
