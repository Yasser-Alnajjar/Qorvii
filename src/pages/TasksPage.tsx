import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import type { Priority, Task, TaskStatus, Workspace } from "../lib/api";
import { useWorkspaces } from "../lib/queries";
import {
  compareTasks,
  NEXT_STATUS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  useClearDone,
  useCreateTask,
  useDeleteTask,
  useTasks,
  useUpdateTask,
} from "../lib/tasks";
import { daysUntil, formatDue } from "../lib/dates";
import { toast } from "../lib/toast";
import { PlusIcon, TrashIcon } from "../components/icons";
import { StatusIcon } from "../components/tasks/StatusIcon";

type StatusFilter = "open" | TaskStatus | "all";
/** "all", "none" (no workspace), or a workspace id. */
type WsFilter = "all" | "none" | number;

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "todo", label: "Todo" },
  { id: "in_progress", label: "In progress" },
  { id: "done", label: "Done" },
  { id: "all", label: "All" },
];

const PRIORITIES: Priority[] = [3, 2, 1];

function matchesStatus(t: Task, f: StatusFilter) {
  return f === "all" ? true : f === "open" ? t.status !== "done" : t.status === f;
}

function matchesWs(t: Task, f: WsFilter) {
  return f === "all" ? true : f === "none" ? t.workspace_id === null : t.workspace_id === f;
}

const fail = (e: Error) => toast(e.message, { error: true });

export function TasksPage() {
  const tasks = useTasks();
  const workspaces = useWorkspaces();
  const clearDone = useClearDone();
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [wsFilter, setWsFilter] = useState<WsFilter>("all");
  const [focus, setFocus] = useState<number | null>(null);

  const all = useMemo(() => tasks.data ?? [], [tasks.data]);
  const wsById = useMemo(() => new Map((workspaces.data ?? []).map((w) => [w.id, w])), [workspaces.data]);
  const active = (workspaces.data ?? []).filter((w) => !w.archived);

  // A task opened from search: show it, whatever the filters hid.
  const focusTask = (location.state as { focusTask?: number } | null)?.focusTask;
  const [handled, setHandled] = useState<number | undefined>(undefined);
  if (focusTask !== handled) {
    setHandled(focusTask);
    if (focusTask !== undefined) {
      setStatus("all");
      setWsFilter("all");
      setFocus(focusTask);
    }
  }
  // Clear it, so opening the same task from search again works.
  useEffect(() => {
    if (focusTask !== undefined) navigate(location.pathname, { replace: true, state: null });
  }, [focusTask, location.pathname, navigate]);

  const inWs = all.filter((t) => matchesWs(t, wsFilter));
  const count = (f: StatusFilter) => inWs.filter((t) => matchesStatus(t, f)).length;
  const rows = inWs.filter((t) => matchesStatus(t, status)).sort(compareTasks);
  const doneCount = all.filter((t) => t.status === "done").length;

  return (
    <>
      <header className="page-header">
        <h1>Tasks</h1>
        <p>One list of your own. A task can carry a workspace label or stand alone.</p>
      </header>
      <div className="page-body fill tasks-body">
        <div className="tasks-toolbar">
          <div className="segmented" role="tablist" aria-label="Status">
            {STATUS_TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={status === t.id}
                className={status === t.id ? "active" : undefined}
                onClick={() => setStatus(t.id)}
              >
                {t.label} <span className="segmented-count">{count(t.id)}</span>
              </button>
            ))}
          </div>
          <div className="chip-bar tasks-ws-filter" role="group" aria-label="Workspace">
            <WsChip on={wsFilter === "all"} onClick={() => setWsFilter("all")}>
              Any workspace
            </WsChip>
            {active.map((w) => (
              <WsChip key={w.id} on={wsFilter === w.id} onClick={() => setWsFilter(w.id)}>
                <span className="ws-dot" style={{ background: w.color ?? "var(--muted)" }} />
                {w.name}
              </WsChip>
            ))}
            <WsChip on={wsFilter === "none"} onClick={() => setWsFilter("none")}>
              No workspace
            </WsChip>
          </div>
        </div>

        <AddTask
          workspaces={active}
          defaultWs={typeof wsFilter === "number" ? wsFilter : null}
          onAdded={() => {
            if (status === "done" || status === "in_progress") setStatus("open");
          }}
        />

        <div className="task-list" role="list" aria-label="Tasks">
          {tasks.isError && <p className="form-error task-empty">{tasks.error.message}</p>}
          {tasks.data && rows.length === 0 && (
            <div className="task-empty">
              {all.length === 0 ? "No tasks yet. Add one above." : "Nothing here. Add a task above."}
            </div>
          )}
          {rows.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              ws={t.workspace_id ? wsById.get(t.workspace_id) : undefined}
              workspaces={active}
              focused={focus === t.id}
              onFocused={() => setFocus(null)}
            />
          ))}
        </div>

        <div className="tasks-footer">
          <span>Click the circle to move a task: Todo, In progress, Done.</span>
          <button
            className="btn"
            disabled={doneCount === 0 || clearDone.isPending}
            onClick={() =>
              clearDone.mutate(undefined, {
                onSuccess: (n) => toast(`Cleared ${n} done ${n === 1 ? "task" : "tasks"}`),
                onError: fail,
              })
            }
          >
            Clear done ({doneCount})
          </button>
        </div>
      </div>
    </>
  );
}

function WsChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={on ? "chip active" : "chip"} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

function AddTask({
  workspaces,
  defaultWs,
  onAdded,
}: {
  workspaces: Workspace[];
  defaultWs: number | null;
  onAdded: () => void;
}) {
  const create = useCreateTask();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [ws, setWs] = useState<number | null>(defaultWs);
  const [due, setDue] = useState("");

  // Filtering by a workspace makes it the default label for new tasks.
  const [lastDefault, setLastDefault] = useState(defaultWs);
  if (lastDefault !== defaultWs) {
    setLastDefault(defaultWs);
    setWs(defaultWs);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      { title, priority, workspace_id: ws, due: due || null },
      {
        onSuccess: () => {
          setTitle("");
          setDue("");
          onAdded();
        },
        onError: fail,
      },
    );
  }

  return (
    <form className="task-add" onSubmit={submit}>
      <PlusIcon size={16} className="muted" />
      <input
        className="task-add-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Add a task, press Enter"
        aria-label="New task"
        maxLength={300}
      />
      <select
        className="input task-add-field"
        value={priority}
        onChange={(e) => setPriority(Number(e.target.value) as Priority)}
        aria-label="Priority"
      >
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_LABELS[p]}
          </option>
        ))}
      </select>
      <select
        className="input task-add-field"
        value={ws ?? ""}
        onChange={(e) => setWs(e.target.value ? Number(e.target.value) : null)}
        aria-label="Workspace"
      >
        <option value="">No workspace</option>
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <input
        type="date"
        className="input task-add-field"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        aria-label="Due date"
      />
      <button type="submit" className="btn primary" disabled={!title.trim() || create.isPending}>
        Add
      </button>
    </form>
  );
}

function TaskRow({
  task: t,
  ws,
  workspaces,
  focused,
  onFocused,
}: {
  task: Task;
  ws: Workspace | undefined;
  workspaces: Workspace[];
  focused: boolean;
  onFocused: () => void;
}) {
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const ref = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const done = t.status === "done";
  const late = !!t.due && !done && daysUntil(t.due) < 0;
  const next = NEXT_STATUS[t.status];

  useEffect(() => {
    if (!focused) return;
    ref.current?.scrollIntoView({ block: "center" });
    const timer = window.setTimeout(onFocused, 2000);
    return () => window.clearTimeout(timer);
  }, [focused, onFocused]);

  const patch = (p: Parameters<typeof update.mutate>[0]["patch"]) =>
    update.mutate({ id: t.id, patch: p }, { onError: fail });

  // An archived workspace is still shown, so it can be changed.
  const wsChoices = ws && !workspaces.some((w) => w.id === ws.id) ? [...workspaces, ws] : workspaces;

  return (
    <div ref={ref} role="listitem" className={`task-row${focused ? " focused" : ""}${done ? " done" : ""}`}>
      <button
        className={t.status === "todo" ? "task-status" : "task-status acc"}
        onClick={() => patch({ status: next })}
        aria-label={`${STATUS_LABELS[t.status]}, click for ${STATUS_LABELS[next]}`}
        title={`${STATUS_LABELS[t.status]}, click for ${STATUS_LABELS[next]}`}
      >
        <StatusIcon status={t.status} />
      </button>

      {editing ? (
        <TitleEditor
          title={t.title}
          onDone={(title) => {
            setEditing(false);
            if (title !== null && title.trim() && title.trim() !== t.title) patch({ title });
          }}
        />
      ) : (
        <button className="task-title" onClick={() => setEditing(true)} title="Click to rename">
          {t.title}
        </button>
      )}

      <label className="task-cell" title="Workspace">
        {ws ? (
          <span className={ws.archived ? "task-ws archived" : "task-ws"}>
            <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
            {ws.name}
          </span>
        ) : (
          <span className="task-placeholder">No workspace</span>
        )}
        <select
          className="cell-select"
          value={t.workspace_id ?? ""}
          onChange={(e) => patch({ workspace_id: e.target.value ? Number(e.target.value) : null })}
          aria-label="Workspace"
        >
          <option value="">No workspace</option>
          {wsChoices.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {w.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </label>

      <label className="task-cell task-priority" title="Priority">
        <PriorityBars priority={t.priority} />
        {PRIORITY_LABELS[t.priority]}
        <select
          className="cell-select"
          value={t.priority}
          onChange={(e) => patch({ priority: Number(e.target.value) as Priority })}
          aria-label="Priority"
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </select>
      </label>

      <label className={late ? "task-cell task-due late" : "task-cell task-due"} title="Due date">
        {t.due ? formatDue(t.due) : <span className="task-placeholder">No date</span>}
        <input
          type="date"
          className="cell-select"
          value={t.due ?? ""}
          onChange={(e) => patch({ due: e.target.value || null })}
          aria-label="Due date"
        />
      </label>

      <button
        className="task-delete"
        onClick={() =>
          remove.mutate(t.id, {
            onSuccess: () => toast(`Deleted “${t.title}”`),
            onError: fail,
          })
        }
        aria-label={`Delete ${t.title}`}
        title="Delete"
      >
        <TrashIcon size={15} />
      </button>
    </div>
  );
}

function TitleEditor({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(title);
  return (
    <input
      className="input task-title-input"
      value={value}
      autoFocus
      maxLength={300}
      aria-label="Task title"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(value);
        if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null);
        }
      }}
    />
  );
}

function PriorityBars({ priority }: { priority: Priority }) {
  return (
    <span className="pri-bars" aria-hidden="true">
      <span className="on" style={{ height: 6 }} />
      <span className={priority >= 2 ? "on" : undefined} style={{ height: 9 }} />
      <span className={priority >= 3 ? "on" : undefined} style={{ height: 12 }} />
    </span>
  );
}
