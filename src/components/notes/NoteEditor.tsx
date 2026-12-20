import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { Note, NotePatch } from "../../lib/api";
import { KIND_LABELS, useNote, useUpdateNote } from "../../lib/notes";
import { toast } from "../../lib/toast";
import { useWorkspaces } from "../../lib/queries";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { MarkdownEditor } from "./MarkdownEditor";
import { ExpandIcon, PanelIcon, ShrinkIcon, TrashIcon } from "../icons";
import { MOD } from "../../lib/search";

import { t } from "../../i18n";
/** Radix selects can't hold an empty value, so "no workspace" is this. */
const NONE = "none";

const DiagramEditor = lazy(() => import("./DiagramEditor"));

type SaveState = "saved" | "dirty" | "saving" | "error";
const SAVE_LABELS: Record<SaveState, string> = {
  saved: t("Saved"),
  dirty: t("Unsaved changes"),
  saving: t("Saving…"),
  error: t("Not saved. Retrying on the next change"),
};

/** Loads the open note. The editor is keyed by id so each note starts fresh. */
export type NoteChrome = {
  listOpen: boolean;
  onToggleList: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

export function NoteEditor({ id, onDelete, chrome }: { id: number; onDelete: () => void; chrome: NoteChrome }) {
  const note = useNote(id);
  if (note.isError) return <div className="empty-state inset">{note.error.message}</div>;
  if (!note.data) return null;
  return <LoadedNote key={id} note={note.data} onDelete={onDelete} chrome={chrome} />;
}

/** The title bar and autosave around either kind of editor. */
function LoadedNote({ note, onDelete, chrome }: { note: Note; onDelete: () => void; chrome: NoteChrome }) {
  const update = useUpdateNote();
  const save = update.mutateAsync;
  const workspaces = useWorkspaces().data ?? [];
  const current = workspaces.find((w) => w.id === note.workspace_id);
  // An archived workspace is offered only to the note already in it.
  const choices = workspaces.filter((w) => !w.archived || w.id === note.workspace_id);
  const [title, setTitle] = useState(note.title);
  const [state, setState] = useState<SaveState>("saved");
  const pending = useRef<NotePatch>({});
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    if (Object.keys(patch).length === 0) return;
    pending.current = {};
    setState("saving");
    try {
      await save({ id: note.id, patch });
      setState(Object.keys(pending.current).length > 0 ? "dirty" : "saved");
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      setState("error");
      toast(e instanceof Error ? e.message : String(e), { error: true });
    }
  }, [save, note.id]);

  const queue = useCallback(
    (patch: NotePatch, delay = 700) => {
      pending.current = { ...pending.current, ...patch };
      setState("dirty");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, delay);
    },
    [flush],
  );

  // Switching notes or leaving the page saves what is waiting.
  useEffect(() => () => void flush(), [flush]);

  function commitTitle() {
    const t = title.trim();
    if (!t) return setTitle(note.title);
    if (t !== note.title) queue({ title: t }, 0);
  }

  return (
    <section className="note-editor">
      <div className="note-bar">
        <button
          className="btn icon-btn"
          onClick={chrome.onToggleList}
          aria-pressed={chrome.listOpen}
          aria-label={chrome.listOpen ? t("Hide the notes list") : t("Show the notes list")}
          title={chrome.listOpen ? t("Hide the notes list") : t("Show the notes list")}
        >
          <PanelIcon size={15} />
        </button>
        <input
          className="note-title"
          value={title}
          maxLength={200}
          aria-label={t("Title")}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <Select
          value={note.workspace_id === null ? NONE : String(note.workspace_id)}
          onValueChange={(v) => queue({ workspace_id: v === NONE ? null : Number(v) }, 0)}
        >
          <SelectTrigger className="note-ws" aria-label={t("Workspace")} title={t("Workspace this note belongs to")}>
            {current ? (
              <span className="task-ws">
                <span className="ws-dot" style={{ background: current.color ?? "var(--muted)" }} />
                {current.name}
              </span>
            ) : (
              <span className="note-ws-none">{t("No workspace")}</span>
            )}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("No workspace")}</SelectItem>
            {choices.map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                {w.name}
                {w.archived ? t(" (archived)") : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="note-kind">{KIND_LABELS[note.kind]}</span>
        <span className={`save-state ${state}`} role="status">
          {SAVE_LABELS[state]}
        </span>
        <button
          className="btn icon-btn"
          onClick={chrome.onToggleFullscreen}
          aria-pressed={chrome.fullscreen}
          aria-label={chrome.fullscreen ? t("Exit full screen") : t("Full screen")}
          title={chrome.fullscreen ? t("Exit full screen (Esc or {MOD}⇧F)", { MOD }) : t("Full screen ({MOD}⇧F)", { MOD })}
        >
          {chrome.fullscreen ? <ShrinkIcon size={15} /> : <ExpandIcon size={15} />}
        </button>
        <button className="btn" onClick={onDelete} aria-label={t("Delete note")} title={t("Delete note")}>
          <TrashIcon size={14} />
        </button>
      </div>
      <div className="note-canvas">
        {note.kind === "markdown" ? (
          <MarkdownEditor initial={note.body} title={title} onChange={(body) => queue({ body })} />
        ) : (
          <Suspense fallback={<div className="note-loading">{t("Loading the whiteboard…")}</div>}>
            <DiagramEditor initial={note.body} onChange={(body) => queue({ body }, 300)} />
          </Suspense>
        )}
      </div>
    </section>
  );
}
