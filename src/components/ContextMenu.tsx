// The window's own right-click menu, in place of the webview's default one.
// Places that bring their own menu (file rows, pinned cards) call
// preventDefault first and are left alone.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../lib/toast";
import type { Script, Task } from "../lib/api";
import { toIsoDate } from "../lib/dates";
import { snoozeTask } from "../lib/deadlines";
import { queryKeys } from "../lib/queries";
import { startRun } from "../lib/scripts";
import { useCreateTask, useDeleteTask, useUpdateTask } from "../lib/tasks";
import { searchFor } from "./search/SearchPalette";

type Field = HTMLInputElement | HTMLTextAreaElement;

type Target = {
  x: number;
  y: number;
  selection: string;
  field: Field | null;
  editable: boolean;
  link: string | null;
  task: Task | null;
  script: Script | null;
};

const TEXT_INPUTS = new Set([
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
  "",
]);

/** The task or script whose row the click landed in, if any. */
function byId<T extends { id: number }>(
  list: T[] | undefined,
  el: Element | null,
  attr: string,
): T | null {
  const id = Number(el?.closest(`[${attr}]`)?.getAttribute(attr));
  return list?.find((x) => x.id === id) ?? null;
}

function fieldOf(el: Element | null): Field | null {
  const f = el?.closest("input, textarea") as Field | null;
  if (!f) return null;
  if (f instanceof HTMLInputElement && !TEXT_INPUTS.has(f.type)) return null;
  return f;
}

function selectionIn(field: Field | null): string {
  if (field) {
    const { selectionStart: a, selectionEnd: b } = field;
    return a != null && b != null ? field.value.slice(a, b) : "";
  }
  return window.getSelection()?.toString() ?? "";
}

export function ContextMenuHost() {
  const [t, setT] = useState<Target | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return; // someone else owns this menu
      e.preventDefault();
      const el = e.target instanceof Element ? e.target : null;
      const field = fieldOf(el);
      const editable = field
        ? !field.readOnly && !field.disabled
        : !!el?.closest("[contenteditable='true'], [contenteditable='']");
      setT({
        x: e.clientX,
        y: e.clientY,
        selection: selectionIn(field),
        field,
        editable,
        link: el?.closest("a[href]")?.getAttribute("href") ?? null,
        task: byId(
          qc.getQueryData<Task[]>(queryKeys.tasks),
          el,
          "data-task-id",
        ),
        script: byId(
          qc
            .getQueriesData<Script[]>({ queryKey: queryKeys.scripts })
            .flatMap(([, v]) => v ?? []),
          el,
          "data-script-id",
        ),
      });
    };
    window.addEventListener("contextmenu", onMenu);
    return () => window.removeEventListener("contextmenu", onMenu);
  }, [qc]);

  return t ? <Menu {...t} onClose={() => setT(null)} /> : null;
}

function Menu({
  x,
  y,
  selection,
  field,
  editable,
  link,
  task,
  script,
  onClose,
}: Target & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const hasSel = selection.length > 0;
  const qc = useQueryClient();
  const update = useUpdateTask();
  const create = useCreateTask();
  const remove = useDeleteTask();
  const fail = (e: unknown) =>
    toast(e instanceof Error ? e.message : String(e), { error: true });
  const day = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return toIsoDate(d);
  };

  useLayoutEffect(() => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top:
        y + r.height > window.innerHeight - 8 ? Math.max(8, y - r.height) : y,
    });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const away = (e: Event) => {
      if (!el.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    document.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      document.removeEventListener("scroll", onClose, true);
    };
  }, [x, y, onClose]);

  const refocus = () => field?.focus();
  const run = (fn: () => void | Promise<unknown>) => () => {
    onClose();
    Promise.resolve(fn()).catch((e) =>
      toast(e instanceof Error ? e.message : String(e), { error: true }),
    );
  };

  const copy = async () => {
    await navigator.clipboard.writeText(selection);
    toast("Copied");
  };
  const cut = async () => {
    await navigator.clipboard.writeText(selection);
    refocus();
    document.execCommand("delete");
  };
  const paste = async () => {
    const text = await navigator.clipboard.readText();
    refocus();
    document.execCommand("insertText", false, text);
  };
  function onKeyDown(e: React.KeyboardEvent) {
    const items = [
      ...ref.current!.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ),
    ];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
      refocus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    }
  }

  const sel = selection.trim();
  const short = sel.length > 24 ? `${sel.slice(0, 24)}…` : sel;
  const canRun =
    !!script &&
    script.available &&
    script.params.length === 0 &&
    !script.confirm;

  return (
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label="Quick actions"
      style={pos}
      onKeyDown={onKeyDown}
    >
      {task && (
        <>
          <Item
            onClick={run(() =>
              update.mutate(
                {
                  id: task.id,
                  patch: { status: task.status === "done" ? "todo" : "done" },
                },
                { onError: fail },
              ),
            )}
          >
            {task.status === "done" ? "Reopen" : "Mark done"}
          </Item>
          <Item
            onClick={run(() =>
              update.mutate(
                { id: task.id, patch: { due: day(0) } },
                { onError: fail },
              ),
            )}
          >
            Due today
          </Item>
          <Item
            onClick={run(() =>
              update.mutate(
                { id: task.id, patch: { due: day(1) } },
                { onError: fail },
              ),
            )}
          >
            Due tomorrow
          </Item>
          {task.due && (
            <Item
              onClick={run(() =>
                update.mutate(
                  { id: task.id, patch: { due: null, due_time: null } },
                  { onError: fail },
                ),
              )}
            >
              Clear due date
            </Item>
          )}
          {task.due && task.status !== "done" && (
            <>
              <Item
                onClick={run(() => {
                  snoozeTask(task.id, 10);
                  toast("Alert snoozed for 10 minutes");
                })}
              >
                Snooze alert 10 min
              </Item>
              <Item
                onClick={run(() => {
                  snoozeTask(task.id, 60);
                  toast("Alert snoozed for 1 hour");
                })}
              >
                Snooze alert 1 hour
              </Item>
            </>
          )}
          <Item
            onClick={run(() =>
              create.mutate(
                {
                  title: `${task.title} (copy)`,
                  priority: task.priority,
                  workspace_id: task.workspace_id,
                  due: task.due,
                  due_time: task.due_time,
                  notes: task.notes,
                },
                { onError: fail },
              ),
            )}
          >
            Duplicate
          </Item>
          <Item
            onClick={run(() =>
              remove.mutate(task.id, {
                onSuccess: () => toast(`Deleted “${task.title}”`),
                onError: fail,
              }),
            )}
          >
            Delete
          </Item>
          <div className="menu-sep" role="separator" />
        </>
      )}
      {script && (
        <>
          <Item
            disabled={!canRun}
            onClick={run(() => {
              void startRun(
                script,
                {},
                () =>
                  void qc.invalidateQueries({ queryKey: queryKeys.scripts }),
              );
            })}
          >
            Run
          </Item>
          {script.command !== null && (
            <Item
              onClick={run(async () => {
                await navigator.clipboard.writeText(script.command!);
                toast("Command copied");
              })}
            >
              Copy command
            </Item>
          )}
          <div className="menu-sep" role="separator" />
        </>
      )}
      {sel && !field && (
        <>
          <Item onClick={run(() => searchFor(sel))}>Search “{short}”</Item>
          <Item
            onClick={run(() =>
              create.mutate(
                { title: sel.slice(0, 200) },
                { onSuccess: () => toast("Task created"), onError: fail },
              ),
            )}
          >
            Create task from selection
          </Item>
          <div className="menu-sep" role="separator" />
        </>
      )}
      {editable && (
        <Item onClick={run(cut)} disabled={!hasSel}>
          Cut
        </Item>
      )}
      <Item onClick={run(copy)} disabled={!hasSel}>
        Copy
      </Item>
      {editable && <Item onClick={run(paste)}>Paste</Item>}
      {link && (
        <>
          <div className="menu-sep" role="separator" />
          <Item
            onClick={run(async () => {
              await navigator.clipboard.writeText(link);
              toast("Link copied");
            })}
          >
            Copy link
          </Item>
        </>
      )}
      <div className="menu-sep" role="separator" />
      <Item onClick={run(() => window.history.back())}>Back</Item>
      <Item onClick={run(() => window.history.forward())}>Forward</Item>
      <Item onClick={run(() => window.location.reload())}>Reload</Item>
    </div>
  );
}

function Item({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      role="menuitem"
      className="menu-item"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
