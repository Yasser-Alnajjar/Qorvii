import { useMemo, useState } from "react";
import type { Task, TaskStatus, Workspace } from "../../lib/api";
import { useWorkspaces } from "../../lib/queries";
import { compareTasks, useClearDoneIn, useTasks, useTasksView } from "../../lib/tasks";
import { toast } from "../../lib/toast";
import { AddTask, TaskRow } from "../TasksPage";
import { TaskBoard } from "../../components/tasks/TaskBoard";
import { BoardIcon, ListIcon } from "../../components/icons";
import { Button } from "@/components/ui/button";

import { t, tc } from "../../i18n";
type StatusFilter = "open" | TaskStatus | "all";

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: t("All") },
  { id: "open", label: tc("filter", "Open") },
  { id: "todo", label: t("Todo") },
  { id: "in_progress", label: t("In progress") },
  { id: "done", label: t("Done") },
];

const matches = (t: Task, f: StatusFilter) =>
  f === "all" ? true : f === "open" ? t.status !== "done" : t.status === f;

const fail = (e: Error) => toast(e.message, { error: true });

/** The Tasks tab: the Tasks page, narrowed to this workspace. */
export function WorkspaceTasks({ ws }: { ws: Workspace }) {
  const tasks = useTasks();
  const wsData = useWorkspaces().data;
  const workspaces = useMemo(() => wsData ?? [], [wsData]);
  const clearDone = useClearDoneIn(ws.id);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [view, setView] = useTasksView();

  const all = useMemo(() => tasks.data ?? [], [tasks.data]);
  const mine = useMemo(
    () => all.filter((t) => t.workspace_id === ws.id),
    [all, ws.id],
  );
  const wsById = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w])),
    [workspaces],
  );
  const rows = mine.filter((t) => matches(t, status)).sort(compareTasks);
  const doneIds = mine.filter((t) => t.status === "done").map((t) => t.id);
  const active = workspaces.filter((w) => !w.archived);

  return (
    <div className="tasks-body workspace-tasks">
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
                {t.label}{" "}
                <span className="segmented-count">
                  {mine.filter((x) => matches(x, t.id)).length}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <AddTask
        workspaces={ws.archived ? [...active, ws] : active}
        defaultWs={ws.id}
        onAdded={() => {
          if (status === "done" || status === "in_progress") setStatus("open");
        }}
      />

      {view === "board" ? (
        <TaskBoard tasks={mine} all={all} wsById={wsById} />
      ) : (
        <div key={status} className="task-list" role="list" aria-label={t("Tasks in {name}", { name: ws.name })}>
          {tasks.isError && (
            <p className="form-error task-empty">{tasks.error.message}</p>
          )}
          {tasks.data && rows.length === 0 && (
            <div className="task-empty">
              {mine.length === 0
                ? t("No tasks in {name} yet. Add one above.", { name: ws.name })
                : t("Nothing here. Add a task above.")}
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
      )}

      <div className="tasks-footer">
        <span>
          {view === "board"
            ? t("Drag a card to another column or place. With a card focused, Alt and the arrow keys move it.")
            : t("Click the circle to move a task: Todo, In progress, Done.")}
        </span>
        <Button
          variant="outline"
          disabled={doneIds.length === 0 || clearDone.isPending}
          onClick={() =>
            clearDone.mutate(doneIds, {
              onSuccess: (n) =>
                toast(t("Cleared {n} done {tasks}", { n, tasks: t(n === 1 ? "task" : "tasks") })),
              onError: fail,
            })
          }
        >
          {t("Clear done ({doneCount})", { doneCount: doneIds.length })}</Button>
      </div>
    </div>
  );
}
