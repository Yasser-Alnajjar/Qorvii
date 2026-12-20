// Tasks: queries, mutations and the order the list shows them in.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type NewTask, type Priority, type Task, type TaskPatch, type TaskStatus } from "./api";
import { queryKeys } from "./queries";

import { t } from "../i18n";
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: t("Todo"),
  in_progress: t("In progress"),
  done: t("Done"),
};

/** What clicking the circle does: Todo → In progress → Done → Todo. */
export const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: "in_progress",
  in_progress: "done",
  done: "todo",
};

export const PRIORITY_LABELS: Record<Priority, string> = { 3: t("High"), 2: t("Medium"), 1: t("Low") };

const STATUS_ORDER: Record<TaskStatus, number> = { in_progress: 0, todo: 1, done: 2 };

/** In progress, then Todo, then Done; inside each, high priority and soonest due first. */
export function compareTasks(a: Task, b: Task) {
  return (
    STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
    b.priority - a.priority ||
    (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
    (a.due_time ?? "99:99").localeCompare(b.due_time ?? "99:99") ||
    a.sort - b.sort ||
    a.id - b.id
  );
}

export function useTasks() {
  return useQuery({ queryKey: queryKeys.tasks, queryFn: api.taskList });
}

/** Tasks not done yet, for the sidebar. */
export function useOpenTaskCount() {
  const q = useTasks();
  return q.data?.filter((t) => t.status !== "done").length;
}

/**
 * A task change refreshes the list and any open search. `optimistic` applies
 * the change to the cached list right away, so the circle answers instantly.
 */
function useTaskMutation<A, R>(fn: (args: A) => Promise<R>, optimistic?: (list: Task[], args: A) => Task[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onMutate: async (args: A) => {
      if (!optimistic) return undefined;
      await qc.cancelQueries({ queryKey: queryKeys.tasks });
      const prev = qc.getQueryData<Task[]>(queryKeys.tasks);
      if (prev) qc.setQueryData(queryKeys.tasks, optimistic(prev, args));
      return { prev };
    },
    onError: (_e, _args, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKeys.tasks, ctx.prev);
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.tasks }),
        qc.invalidateQueries({ queryKey: [...queryKeys.files, "search"] }),
      ]),
  });
}

export const useCreateTask = () => useTaskMutation((input: NewTask) => api.taskCreate(input));

export const useUpdateTask = () =>
  useTaskMutation(
    ({ id, patch }: { id: number; patch: TaskPatch }) => api.taskUpdate(id, patch),
    (list, { id, patch }) => list.map((t) => (t.id === id ? ({ ...t, ...patch } as Task) : t)),
  );

export const useDeleteTask = () =>
  useTaskMutation(
    (id: number) => api.taskDelete(id),
    (list, id) => list.filter((t) => t.id !== id),
  );

export const useClearDone = () =>
  useTaskMutation(
    () => api.taskClearDone(),
    (list) => list.filter((t) => t.status !== "done"),
  );

/** Removes the done tasks of one workspace only, leaving the others' alone. */
export const useClearDoneIn = (workspaceId: number) =>
  useTaskMutation(
    async (ids: number[]) => {
      await Promise.all(ids.map((id) => api.taskDelete(id)));
      return ids.length;
    },
    (list, ids) => list.filter((t) => !ids.includes(t.id) && !(t.status === "done" && t.workspace_id === workspaceId)),
  );

/** Board order: the place a task was put in its column, oldest first when none was chosen. */
export function compareBySort(a: Task, b: Task) {
  return a.sort - b.sort || a.id - b.id;
}

/**
 * Puts a task in a column at a place: `order` is that column's whole order
 * afterwards, the task included. A move to another column changes its status first.
 */
export const useMoveTask = () =>
  useTaskMutation(
    async ({ id, status, order, from }: { id: number; status: TaskStatus; order: number[]; from: TaskStatus }) => {
      if (status !== from) await api.taskUpdate(id, { status });
      await api.taskReorder(status, order);
    },
    (list, { id, status, order }) => {
      const place = new Map(order.map((tid, i) => [tid, i + 1]));
      return list.map((t) => {
        const sort = place.get(t.id);
        if (t.id === id) return { ...t, status, sort: sort ?? t.sort };
        return sort !== undefined && t.status === status ? { ...t, sort } : t;
      });
    },
  );

type TasksView = "list" | "board";
const VIEW_KEY = "qorvii.tasks.view";

/** List or board, remembered between visits. */
export function useTasksView(): [TasksView, (v: TasksView) => void] {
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
