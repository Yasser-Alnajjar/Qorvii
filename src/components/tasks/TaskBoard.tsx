// The Tasks board: a column per status, cards in the order they were put.
// Dragging uses pointer events, not HTML drag and drop, which the desktop
// window keeps for dropping files on Windows.

import { useEffect, useRef, useState } from "react";
import type { Task, TaskStatus, Workspace } from "../../lib/api";
import { compareBySort, NEXT_STATUS, PRIORITY_LABELS, STATUS_LABELS, useDeleteTask, useMoveTask, useUpdateTask } from "../../lib/tasks";
import { formatDue, formatDueAt } from "../../lib/dates";
import { dueClass, useAlertPrefs } from "../../lib/deadlines";
import { toast } from "../../lib/toast";
import { PriorityBars, TitleEditor } from "../../pages/TasksPage";
import { StatusIcon } from "./StatusIcon";
import { TrashIcon } from "../icons";

import { isRtl, t } from "../../i18n";

const COLUMNS: TaskStatus[] = ["todo", "in_progress", "done"];
/** How far the pointer moves before a press becomes a drag. */
const DRAG_START = 5;

const fail = (e: Error) => toast(e.message, { error: true });

type Drag = { id: number; from: TaskStatus; dx: number; dy: number; x: number; y: number; width: number };
type Target = { status: TaskStatus; index: number };

export function TaskBoard({
  tasks,
  all,
  wsById,
}: {
  /** The tasks shown (after the workspace filter). */
  tasks: Task[];
  /** Every task: a column's order covers the hidden ones too. */
  all: Task[];
  wsById: Map<number, Workspace>;
}) {
  const move = useMoveTask();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; from: TaskStatus; x: number; y: number; card: HTMLElement } | null>(null);
  const dragged = useRef(false);

  const column = (s: TaskStatus) => tasks.filter((t) => t.status === s).sort(compareBySort);

  /** Puts `id` in `status` before the shown card at `index` (or after the last one). */
  function place(id: number, from: TaskStatus, status: TaskStatus, index: number) {
    const shown = column(status).filter((t) => t.id !== id);
    const full = all.filter((t) => t.status === status && t.id !== id).sort(compareBySort).map((t) => t.id);
    const before = shown[index];
    let at = before ? full.indexOf(before.id) : shown.length > 0 ? full.indexOf(shown[shown.length - 1].id) + 1 : full.length;
    if (at < 0) at = full.length;
    const order = [...full.slice(0, at), id, ...full.slice(at)];
    const current = all.filter((t) => t.status === status).sort(compareBySort).map((t) => t.id);
    if (from === status && order.join() === current.join()) return;
    move.mutate({ id, status, order, from }, { onError: fail });
  }

  /** Where the pointer is: the column under it, and the place among its cards. */
  function targetAt(x: number, y: number, id: number): Target | null {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]");
    if (!col || !boardRef.current?.contains(col)) return null;
    const status = col.dataset.column as TaskStatus;
    const cards = [...col.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => Number(c.dataset.card) !== id);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        index = i;
        break;
      }
    }
    return { status, index };
  }

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const p = press.current;
      if (!p) return;
      if (!drag) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_START) return;
        const r = p.card.getBoundingClientRect();
        dragged.current = true;
        setDrag({ id: p.id, from: p.from, dx: p.x - r.left, dy: p.y - r.top, x: e.clientX, y: e.clientY, width: r.width });
      } else {
        setDrag({ ...drag, x: e.clientX, y: e.clientY });
      }
      setTarget(targetAt(e.clientX, e.clientY, p.id));
    }
    function onUp() {
      const p = press.current;
      press.current = null;
      if (p && drag && target) place(p.id, p.from, target.status, target.index);
      setDrag(null);
      setTarget(null);
      // The click that ends a drag is not a click on the card.
      window.setTimeout(() => (dragged.current = false));
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && press.current) {
        press.current = null;
        setDrag(null);
        setTarget(null);
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, target, tasks, all]);

  function onPointerDown(e: React.PointerEvent<HTMLElement>, task: Task) {
    if (e.button !== 0) return;
    // Buttons, fields and menus inside a card keep their own clicks.
    if ((e.target as HTMLElement).closest("button, input, [role='combobox'], a")) return;
    press.current = { id: task.id, from: task.status, x: e.clientX, y: e.clientY, card: e.currentTarget };
  }

  /** Alt + arrows: left and right change the column, up and down the place in it. */
  function onKeyDown(e: React.KeyboardEvent<HTMLElement>, task: Task) {
    if (!e.altKey) return;
    const col = column(task.status);
    const i = col.findIndex((t) => t.id === task.id);
    const c = COLUMNS.indexOf(task.status);
    const forward = isRtl() ? "ArrowLeft" : "ArrowRight";
    const back = isRtl() ? "ArrowRight" : "ArrowLeft";
    let next: Target | null = null;
    if (e.key === forward && c < COLUMNS.length - 1) next = { status: COLUMNS[c + 1], index: column(COLUMNS[c + 1]).length };
    else if (e.key === back && c > 0) next = { status: COLUMNS[c - 1], index: column(COLUMNS[c - 1]).length };
    else if (e.key === "ArrowUp" && i > 0) next = { status: task.status, index: i - 1 };
    else if (e.key === "ArrowDown" && i < col.length - 1) next = { status: task.status, index: i + 1 };
    if (!next) return;
    e.preventDefault();
    place(task.id, task.status, next.status, next.index);
    // Keep the focus on the card where it lands.
    const id = task.id;
    window.setTimeout(() => boardRef.current?.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus(), 50);
  }

  const draggedTask = drag ? tasks.find((t) => t.id === drag.id) : undefined;

  return (
    <div className={drag ? "task-board dragging" : "task-board"} ref={boardRef}>
      {COLUMNS.map((status) => {
        const cards = column(status);
        const over = target?.status === status;
        const shown = drag ? cards.filter((c) => c.id !== drag.id) : cards;
        return (
          <section
            key={status}
            className={over ? "task-column over" : "task-column"}
            data-column={status}
            aria-label={STATUS_LABELS[status]}
          >
            <header className="task-column-head">
              <StatusIcon status={status} />
              <span>{STATUS_LABELS[status]}</span>
              <span className="segmented-count">{cards.length}</span>
            </header>
            <div className="task-column-cards" role="list">
              {shown.map((task, i) => (
                <div key={task.id} className="task-card-slot">
                  {over && target.index === i && <div className="task-drop" />}
                  <TaskCard
                    task={task}
                    ws={task.workspace_id ? wsById.get(task.workspace_id) : undefined}
                    onPointerDown={(e) => onPointerDown(e, task)}
                    onKeyDown={(e) => onKeyDown(e, task)}
                    wasDragged={() => dragged.current}
                  />
                </div>
              ))}
              {over && target.index >= shown.length && <div className="task-drop" />}
              {cards.length === 0 && !over && <div className="task-column-empty">{t("No tasks")}</div>}
            </div>
          </section>
        );
      })}
      {drag && draggedTask && (
        <div
          className="task-card-ghost"
          style={{ width: drag.width, transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)` }}
          aria-hidden="true"
        >
          <TaskCard task={draggedTask} ws={draggedTask.workspace_id ? wsById.get(draggedTask.workspace_id) : undefined} ghost />
        </div>
      )}
    </div>
  );
}

function TaskCard({
  task,
  ws,
  ghost = false,
  onPointerDown,
  onKeyDown,
  wasDragged,
}: {
  task: Task;
  ws: Workspace | undefined;
  ghost?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  wasDragged?: () => boolean;
}) {
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const [prefs] = useAlertPrefs();
  const [editing, setEditing] = useState(false);
  const next = NEXT_STATUS[task.status];
  const done = task.status === "done";
  const patch = (p: Parameters<typeof update.mutate>[0]["patch"]) =>
    update.mutate({ id: task.id, patch: p }, { onError: fail });

  return (
    <div
      role="listitem"
      tabIndex={ghost ? -1 : 0}
      data-card={ghost ? undefined : task.id}
      className={`task-card${done ? " done" : ""} pri-${task.priority}`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      aria-label={task.title}
    >
      <div className="task-card-top">
        <button
          className={task.status === "todo" ? "task-status" : "task-status acc"}
          onClick={() => !wasDragged?.() && patch({ status: next })}
          aria-label={t("{status}, click for {next}", { status: STATUS_LABELS[task.status], next: STATUS_LABELS[next] })}
          title={t("{status}, click for {next}", { status: STATUS_LABELS[task.status], next: STATUS_LABELS[next] })}
          tabIndex={ghost ? -1 : 0}
        >
          <StatusIcon status={task.status} />
        </button>
        {editing ? (
          <TitleEditor
            title={task.title}
            onDone={(title) => {
              setEditing(false);
              if (title !== null && title.trim() && title.trim() !== task.title) patch({ title });
            }}
          />
        ) : (
          <button
            className="task-title task-card-title"
            onClick={() => !wasDragged?.() && setEditing(true)}
            title={t("Click to rename")}
            tabIndex={ghost ? -1 : 0}
          >
            {task.title}
          </button>
        )}
        {!ghost && (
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
            <TrashIcon size={14} />
          </button>
        )}
      </div>
      <div className="task-card-meta">
        <span className={`task-priority pri-${task.priority}`} title={t("Priority")}>
          <PriorityBars priority={task.priority} />
          {PRIORITY_LABELS[task.priority]}
        </span>
        {ws && (
          <span className={ws.archived ? "task-ws archived" : "task-ws"}>
            <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
            {ws.name}
          </span>
        )}
        {task.due && (
          <span className={`${dueClass(task, prefs)} task-card-due`} title={t("Due date")}>
            {task.due_time ? formatDueAt(task.due, task.due_time) : formatDue(task.due)}
          </span>
        )}
      </div>
    </div>
  );
}
