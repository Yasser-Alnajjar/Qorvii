import { useMemo, useState } from "react";
import type { Task, TaskStatus, Workspace } from "../../lib/api";
import { useWorkspaces } from "../../lib/queries";
import { compareTasks, useTasks } from "../../lib/tasks";
import { AddTask, TaskRow } from "../TasksPage";

type StatusFilter = "open" | TaskStatus | "all";

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "todo", label: "Todo" },
  { id: "in_progress", label: "In progress" },
  { id: "done", label: "Done" },
];

const matches = (t: Task, f: StatusFilter) =>
  f === "all" ? true : f === "open" ? t.status !== "done" : t.status === f;

/** The Tasks tab: the same task list, narrowed to this workspace. */
export function WorkspaceTasks({ ws }: { ws: Workspace }) {
  const tasks = useTasks();
  const workspaces = useWorkspaces().data ?? [];
  const [status, setStatus] = useState<StatusFilter>("open");

  const mine = useMemo(
    () => (tasks.data ?? []).filter((t) => t.workspace_id === ws.id),
    [tasks.data, ws.id],
  );
  const rows = mine.filter((t) => matches(t, status)).sort(compareTasks);
  const active = workspaces.filter((w) => !w.archived);

  return (
    <div className="tasks-body workspace-tasks">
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
              {t.label}{" "}
              <span className="segmented-count">
                {mine.filter((x) => matches(x, t.id)).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      <AddTask
        workspaces={ws.archived ? [...active, ws] : active}
        defaultWs={ws.id}
        onAdded={() => {
          if (status === "done" || status === "in_progress") setStatus("open");
        }}
      />

      <div className="task-list" role="list" aria-label={`Tasks in ${ws.name}`}>
        {tasks.isError && (
          <p className="form-error task-empty">{tasks.error.message}</p>
        )}
        {tasks.data && rows.length === 0 && (
          <div className="task-empty">
            {mine.length === 0
              ? `No tasks in ${ws.name} yet. Add one above.`
              : "Nothing here. Add a task above."}
          </div>
        )}
        {rows.map((t) => (
          <TaskRow
            key={t.id}
            task={t}
            ws={ws}
            workspaces={active}
            focused={false}
            onFocused={() => undefined}
          />
        ))}
      </div>
    </div>
  );
}
