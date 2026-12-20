import { useEffect, useRef, useState } from "react";
import type { Priority, Task, Workspace } from "../lib/api";
import {
  NEXT_STATUS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  useCreateTask,
  useDeleteTask,
  useUpdateTask,
} from "../lib/tasks";
import { todayIso } from "../lib/dates";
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
import { dueClass, useAlertPrefs } from "../lib/deadlines";
import { StatusIcon } from "../components/tasks/StatusIcon";

import { t } from "../i18n";
const PRIORITIES: Priority[] = [3, 2, 1];

const fail = (e: Error) => toast(e.message, { error: true });

/** Adds a task to a workspace. */
export function AddTask({
  workspaceId,
  onAdded,
}: {
  workspaceId: number;
  onAdded: () => void;
}) {
  const create = useCreateTask();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [due, setDue] = useState("");
  const [dueTime, setDueTime] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      {
        title,
        priority,
        workspace_id: workspaceId,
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
        className="task-add-title border-0 focus-visible:ring-0"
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
        <SelectTrigger
          className={`w-30 pri-${priority}`}
          aria-label={t("Priority")}
        >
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
        {t("Add")}
      </Button>
    </form>
  );
}

/** One task. Its workspace can be changed, which moves it there. */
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
        aria-label={t("{status}, click for {next}", {
          status: STATUS_LABELS[task.status],
          next: STATUS_LABELS[next],
        })}
        title={t("{status}, click for {next}", {
          status: STATUS_LABELS[task.status],
          next: STATUS_LABELS[next],
        })}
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
        value={String(task.workspace_id)}
        onValueChange={(v) => patch({ workspace_id: Number(v) })}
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
          ) : null}
        </SelectTrigger>
        <SelectContent>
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

      <div className={dueClass(task, prefs)} title={t("Due date")}>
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
            onSuccess: () =>
              toast(t("Deleted “{title}”", { title: task.title })),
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
