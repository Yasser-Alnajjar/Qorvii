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
import { todayIso } from "../lib/dates";
import { toast } from "../lib/toast";
import { BoardIcon, ListIcon, PlusIcon, TrashIcon } from "../components/icons";
import { TaskBoard } from "../components/tasks/TaskBoard";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { dueClass, useAlertPrefs } from "../lib/deadlines";
import { StatusIcon } from "../components/tasks/StatusIcon";

import { t, tc } from "../i18n";
import { PageTitle } from "../components/PageTitle";
type StatusFilter = "open" | TaskStatus | "all";
/** "all", "none" (no workspace), or a workspace id. */
type WsFilter = "all" | "none" | number;

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: t("All") },
  { id: "open", label: tc("filter", "Open") },
  { id: "todo", label: t("Todo") },
  { id: "in_progress", label: t("In progress") },
  { id: "done", label: t("Done") },
];

const PRIORITIES: Priority[] = [3, 2, 1];
/** Radix selects can't hold an empty value, so "no workspace" is this. */
const NONE = "none";

function matchesStatus(t: Task, f: StatusFilter) {
  return f === "all"
    ? true
    : f === "open"
      ? t.status !== "done"
      : t.status === f;
}

function matchesWs(t: Task, f: WsFilter) {
  return f === "all"
    ? true
    : f === "none"
      ? t.workspace_id === null
      : t.workspace_id === f;
}

const fail = (e: Error) => toast(e.message, { error: true });

export function TasksPage() {
  const tasks = useTasks();
  const workspaces = useWorkspaces();
  const clearDone = useClearDone();
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [wsFilter, setWsFilter] = useState<WsFilter>("all");
  const [focus, setFocus] = useState<number | null>(null);
  const [view, setView] = useTasksView();

  const all = useMemo(() => tasks.data ?? [], [tasks.data]);
  const wsById = useMemo(
    () => new Map((workspaces.data ?? []).map((w) => [w.id, w])),
    [workspaces.data],
  );
  const active = (workspaces.data ?? []).filter((w) => !w.archived);

  // A task opened from search: show it, whatever the filters hid.
  const focusTask = (location.state as { focusTask?: number } | null)
    ?.focusTask;
  const [handled, setHandled] = useState<number | undefined>(undefined);
  if (focusTask !== handled) {
    setHandled(focusTask);
    if (focusTask !== undefined) {
      setStatus("all");
      setWsFilter("all");
      setView("list");
      setFocus(focusTask);
    }
  }
  // Clear it, so opening the same task from search again works.
  useEffect(() => {
    if (focusTask !== undefined)
      navigate(location.pathname, { replace: true, state: null });
  }, [focusTask, location.pathname, navigate]);

  const inWs = all.filter((t) => matchesWs(t, wsFilter));
  const count = (f: StatusFilter) =>
    inWs.filter((t) => matchesStatus(t, f)).length;
  const rows = inWs.filter((t) => matchesStatus(t, status)).sort(compareTasks);
  const doneCount = all.filter((t) => t.status === "done").length;

  return (
    <>
      <header className="page-header">
        <PageTitle>{t("Tasks")}</PageTitle>
        <p>
          {t("One list of your own. A task can carry a workspace label or stand alone.")}</p>
      </header>
      <div className="page-body fill tasks-body">
        <div className="tasks-toolbar">
          <div className="segmented tasks-view" role="radiogroup" aria-label={t("View")}>
            <button
              role="radio"
              aria-checked={view === "list"}
              className={view === "list" ? "active" : undefined}
              onClick={() => setView("list")}
              title={t("List")}
            >
              <ListIcon size={14} /> {t("List")}
            </button>
            <button
              role="radio"
              aria-checked={view === "board"}
              className={view === "board" ? "active" : undefined}
              onClick={() => setView("board")}
              title={t("Board")}
            >
              <BoardIcon size={14} /> {t("Board")}
            </button>
          </div>
          {view === "list" && (
          <div className="segmented" role="tablist" aria-label={t("Status")}>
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
          )}
          <div
            className="chip-bar tasks-ws-filter"
            role="group"
            aria-label={t("Workspace")}
          >
            <WsChip on={wsFilter === "all"} onClick={() => setWsFilter("all")}>
              {t("Any workspace")}</WsChip>
            {active.map((w) => (
              <WsChip
                key={w.id}
                on={wsFilter === w.id}
                onClick={() => setWsFilter(w.id)}
              >
                <span
                  className="ws-dot"
                  style={{ background: w.color ?? "var(--muted)" }}
                />
                {w.name}
              </WsChip>
            ))}
            <WsChip
              on={wsFilter === "none"}
              onClick={() => setWsFilter("none")}
            >
              {t("No workspace")}</WsChip>
          </div>
        </div>

        <AddTask
          workspaces={active}
          defaultWs={typeof wsFilter === "number" ? wsFilter : null}
          onAdded={() => {
            if (status === "done" || status === "in_progress")
              setStatus("open");
          }}
        />

        {view === "board" ? (
          <TaskBoard key={String(wsFilter)} tasks={inWs} all={all} wsById={wsById} />
        ) : (
        // Keyed on the filters, so a new filter replays the list's entrance.
        <div key={`${status}:${wsFilter}`} className="task-list" role="list" aria-label={t("Tasks")}>
          {tasks.isError && (
            <p className="form-error task-empty">{tasks.error.message}</p>
          )}
          {tasks.data && rows.length === 0 && (
            <div className="task-empty">
              {all.length === 0
                ? t("No tasks yet. Add one above.")
                : t("Nothing here. Add a task above.")}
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
        )}

        <div className="tasks-footer">
          <span>
            {view === "board"
              ? t("Drag a card to another column or place. With a card focused, Alt and the arrow keys move it.")
              : t("Click the circle to move a task: Todo, In progress, Done.")}
          </span>
          <Button
            variant="outline"
            disabled={doneCount === 0 || clearDone.isPending}
            onClick={() =>
              clearDone.mutate(undefined, {
                onSuccess: (n) =>
                  toast(t("Cleared {n} done {tasks}", { n, tasks: t(n === 1 ? "task" : "tasks") })),
                onError: fail,
              })
            }
          >
            {t("Clear done ({doneCount})", { doneCount })}</Button>
        </div>
      </div>
    </>
  );
}

type TasksView = "list" | "board";
const VIEW_KEY = "qorvii.tasks.view";

/** List or board, remembered between visits. */
function useTasksView(): [TasksView, (v: TasksView) => void] {
  const [view, setView] = useState<TasksView>(() =>
    localStorage.getItem(VIEW_KEY) === "board" ? "board" : "list",
  );
  return [
    view,
    (v) => {
      localStorage.setItem(VIEW_KEY, v);
      setView(v);
    },
  ];
}

export function WsChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={on ? "chip active" : "chip"}
      aria-pressed={on}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function AddTask({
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
  const [dueTime, setDueTime] = useState("");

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
      {
        title,
        priority,
        workspace_id: ws,
        due: due || null,
        due_time: due && dueTime ? dueTime : null,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDue("");
          setDueTime("");
          onAdded();
        },
        onError: fail,
      },
    );
  }

  return (
    <form className="task-add" onSubmit={submit}>
      <PlusIcon size={16} className="muted" />
      <Input
        className="task-add-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t("Add a task, press Enter")}
        aria-label={t("New task")}
        maxLength={300}
      />
      <Select
        value={String(priority)}
        onValueChange={(v) => setPriority(Number(v) as Priority)}
      >
        <SelectTrigger className={`w-30 pri-${priority}`} aria-label={t("Priority")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRIORITIES.map((p) => (
            <SelectItem key={p} value={String(p)}>
              <span className={`pri-${p} inline-flex items-center`}>
                <span className="pri-dot" />
                {PRIORITY_LABELS[p]}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={ws === null ? NONE : String(ws)}
        onValueChange={(v) => setWs(v === NONE ? null : Number(v))}
      >
        <SelectTrigger className="w-37.5" aria-label={t("Workspace")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("No workspace")}</SelectItem>
          {workspaces.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <DatePicker
        value={due}
        onChange={(v) => {
          setDue(v);
          if (!v) setDueTime("");
        }}
        time={dueTime}
        onTimeChange={(t) => {
          setDueTime(t);
          if (t && !due) setDue(todayIso());
        }}
        placeholder={t("Due date")}
      />
      <Button type="submit" disabled={!title.trim() || create.isPending}>
        {t("Add")}</Button>
    </form>
  );
}

export function TaskRow({
  task,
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
  const done = task.status === "done";
  const [prefs] = useAlertPrefs();
  const next = NEXT_STATUS[task.status];

  useEffect(() => {
    if (!focused) return;
    ref.current?.scrollIntoView({ block: "center" });
    const timer = window.setTimeout(onFocused, 2000);
    return () => window.clearTimeout(timer);
  }, [focused, onFocused]);

  const patch = (p: Parameters<typeof update.mutate>[0]["patch"]) =>
    update.mutate({ id: task.id, patch: p }, { onError: fail });

  // An archived workspace is still shown, so it can be changed.
  const wsChoices =
    ws && !workspaces.some((w) => w.id === ws.id)
      ? [...workspaces, ws]
      : workspaces;

  return (
    <div
      ref={ref}
      role="listitem"
      data-task-id={task.id}
      className={`task-row${focused ? " focused" : ""}${done ? " done" : ""}`}
    >
      <button
        className={task.status === "todo" ? "task-status" : "task-status acc"}
        onClick={() => patch({ status: next })}
        aria-label={t("{status}, click for {next}", { status: STATUS_LABELS[task.status], next: STATUS_LABELS[next] })}
        title={t("{status}, click for {next}", { status: STATUS_LABELS[task.status], next: STATUS_LABELS[next] })}
      >
        <StatusIcon status={task.status} />
      </button>

      {editing ? (
        <TitleEditor
          title={task.title}
          onDone={(title) => {
            setEditing(false);
            if (title !== null && title.trim() && title.trim() !== task.title)
              patch({ title });
          }}
        />
      ) : (
        <button
          className="task-title"
          onClick={() => setEditing(true)}
          title={t("Click to rename")}
        >
          {task.title}
        </button>
      )}

      <Select
        value={task.workspace_id === null ? NONE : String(task.workspace_id)}
        onValueChange={(v) =>
          patch({ workspace_id: v === NONE ? null : Number(v) })
        }
      >
        <SelectTrigger
          className="task-cell"
          aria-label={t("Workspace")}
          title={t("Workspace")}
        >
          {ws ? (
            <span className={ws.archived ? "task-ws archived" : "task-ws"}>
              <span
                className="ws-dot"
                style={{ background: ws.color ?? "var(--muted)" }}
              />
              {ws.name}
            </span>
          ) : (
            <span className="task-placeholder">{t("No workspace")}</span>
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("No workspace")}</SelectItem>
          {wsChoices.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.name}
              {w.archived ? t(" (archived)") : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={String(task.priority)}
        onValueChange={(v) => patch({ priority: Number(v) as Priority })}
      >
        <SelectTrigger
          className={`task-cell task-priority pri-${task.priority}`}
          aria-label={t("Priority")}
          title={t("Priority")}
        >
          <PriorityBars priority={task.priority} />
          {PRIORITY_LABELS[task.priority]}
        </SelectTrigger>
        <SelectContent>
          {PRIORITIES.map((p) => (
            <SelectItem key={p} value={String(p)}>
              <span className={`pri-${p} inline-flex items-center`}>
                <span className="pri-dot" />
                {PRIORITY_LABELS[p]}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div
        className={dueClass(task, prefs)}
        title={t("Due date")}
      >
        <DatePicker
          variant="cell"
          value={task.due ?? ""}
          onChange={(v) =>
            patch(v ? { due: v } : { due: null, due_time: null })
          }
          time={task.due_time ?? ""}
          onTimeChange={(v) =>
            patch(
              v && !task.due
                ? { due: todayIso(), due_time: v }
                : { due_time: v || null },
            )
          }
          className="task-due-btn"
        />
      </div>

      <button
        className="task-delete"
        onClick={() =>
          remove.mutate(task.id, {
            onSuccess: () => toast(t("Deleted “{title}”", { title: task.title })),
            onError: fail,
          })
        }
        aria-label={t("Delete {title}", { title: task.title })}
        title={t("Delete")}
      >
        <TrashIcon size={15} />
      </button>
    </div>
  );
}

export function TitleEditor({
  title,
  onDone,
}: {
  title: string;
  onDone: (title: string | null) => void;
}) {
  const [value, setValue] = useState(title);
  return (
    <Input
      className="task-title-input"
      value={value}
      autoFocus
      maxLength={300}
      aria-label={t("Task title")}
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

export function PriorityBars({ priority }: { priority: Priority }) {
  return (
    <span className="pri-bars" aria-hidden="true">
      <span className="on" style={{ height: 6 }} />
      <span
        className={priority >= 2 ? "on" : undefined}
        style={{ height: 9 }}
      />
      <span
        className={priority >= 3 ? "on" : undefined}
        style={{ height: 12 }}
      />
    </span>
  );
}
