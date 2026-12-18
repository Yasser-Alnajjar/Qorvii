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
import { daysUntil, todayIso } from "../lib/dates";
import { toast } from "../lib/toast";
import { PlusIcon, TrashIcon } from "../components/icons";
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
import { isLate, isNearing, useAlertPrefs } from "../lib/deadlines";
import { StatusIcon } from "../components/tasks/StatusIcon";

type StatusFilter = "open" | TaskStatus | "all";
/** "all", "none" (no workspace), or a workspace id. */
type WsFilter = "all" | "none" | number;

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "todo", label: "Todo" },
  { id: "in_progress", label: "In progress" },
  { id: "done", label: "Done" },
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
        <h1>Tasks</h1>
        <p>
          One list of your own. A task can carry a workspace label or stand
          alone.
        </p>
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
          <div
            className="chip-bar tasks-ws-filter"
            role="group"
            aria-label="Workspace"
          >
            <WsChip on={wsFilter === "all"} onClick={() => setWsFilter("all")}>
              Any workspace
            </WsChip>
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
              No workspace
            </WsChip>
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

        <div className="task-list" role="list" aria-label="Tasks">
          {tasks.isError && (
            <p className="form-error task-empty">{tasks.error.message}</p>
          )}
          {tasks.data && rows.length === 0 && (
            <div className="task-empty">
              {all.length === 0
                ? "No tasks yet. Add one above."
                : "Nothing here. Add a task above."}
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
          <Button
            variant="outline"
            disabled={doneCount === 0 || clearDone.isPending}
            onClick={() =>
              clearDone.mutate(undefined, {
                onSuccess: (n) =>
                  toast(`Cleared ${n} done ${n === 1 ? "task" : "tasks"}`),
                onError: fail,
              })
            }
          >
            Clear done ({doneCount})
          </Button>
        </div>
      </div>
    </>
  );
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
        placeholder="Add a task, press Enter"
        aria-label="New task"
        maxLength={300}
      />
      <Select
        value={String(priority)}
        onValueChange={(v) => setPriority(Number(v) as Priority)}
      >
        <SelectTrigger className={`w-30 pri-${priority}`} aria-label="Priority">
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
        <SelectTrigger className="w-37.5" aria-label="Workspace">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No workspace</SelectItem>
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
        placeholder="Due date"
      />
      <Button type="submit" disabled={!title.trim() || create.isPending}>
        Add
      </Button>
    </form>
  );
}

export function TaskRow({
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
  const [prefs] = useAlertPrefs();
  const late = isLate(t);
  // Due today (or within the hour you chose, for a timed task): red like High.
  const urgent =
    !!t.due &&
    !done &&
    (t.due_time ? isNearing(t, prefs) : daysUntil(t.due) === 0);
  const soon = prefs.enabled && !late && !urgent && isNearing(t, prefs);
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
  const wsChoices =
    ws && !workspaces.some((w) => w.id === ws.id)
      ? [...workspaces, ws]
      : workspaces;

  return (
    <div
      ref={ref}
      role="listitem"
      data-task-id={t.id}
      className={`task-row${focused ? " focused" : ""}${done ? " done" : ""}`}
    >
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
            if (title !== null && title.trim() && title.trim() !== t.title)
              patch({ title });
          }}
        />
      ) : (
        <button
          className="task-title"
          onClick={() => setEditing(true)}
          title="Click to rename"
        >
          {t.title}
        </button>
      )}

      <Select
        value={t.workspace_id === null ? NONE : String(t.workspace_id)}
        onValueChange={(v) =>
          patch({ workspace_id: v === NONE ? null : Number(v) })
        }
      >
        <SelectTrigger
          className="task-cell"
          aria-label="Workspace"
          title="Workspace"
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
            <span className="task-placeholder">No workspace</span>
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No workspace</SelectItem>
          {wsChoices.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.name}
              {w.archived ? " (archived)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={String(t.priority)}
        onValueChange={(v) => patch({ priority: Number(v) as Priority })}
      >
        <SelectTrigger
          className={`task-cell task-priority pri-${t.priority}`}
          aria-label="Priority"
          title="Priority"
        >
          <PriorityBars priority={t.priority} />
          {PRIORITY_LABELS[t.priority]}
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
        className={
          late || urgent ? "task-due late" : soon ? "task-due soon" : "task-due"
        }
        title="Due date"
      >
        <DatePicker
          variant="cell"
          value={t.due ?? ""}
          onChange={(v) =>
            patch(v ? { due: v } : { due: null, due_time: null })
          }
          time={t.due_time ?? ""}
          onTimeChange={(v) =>
            patch(
              v && !t.due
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

function TitleEditor({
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
