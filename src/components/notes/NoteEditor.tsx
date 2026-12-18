import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { Note, NotePatch } from "../../lib/api";
import { KIND_LABELS, useNote, useUpdateNote } from "../../lib/notes";
import { toast } from "../../lib/toast";
import { MarkdownEditor } from "./MarkdownEditor";
import { ExpandIcon, PanelIcon, ShrinkIcon, TrashIcon } from "../icons";
import { MOD } from "../../lib/search";

const DiagramEditor = lazy(() => import("./DiagramEditor"));

type SaveState = "saved" | "dirty" | "saving" | "error";
const SAVE_LABELS: Record<SaveState, string> = {
  saved: "Saved",
  dirty: "Unsaved changes",
  saving: "Saving…",
  error: "Not saved. Retrying on the next change",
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
          aria-label={chrome.listOpen ? "Hide the notes list" : "Show the notes list"}
          title={chrome.listOpen ? "Hide the notes list" : "Show the notes list"}
        >
          <PanelIcon size={15} />
        </button>
        <input
          className="note-title"
          value={title}
          maxLength={200}
          aria-label="Title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span className="note-kind">{KIND_LABELS[note.kind]}</span>
        <span className={`save-state ${state}`} role="status">
          {SAVE_LABELS[state]}
        </span>
        <button
          className="btn icon-btn"
          onClick={chrome.onToggleFullscreen}
          aria-pressed={chrome.fullscreen}
          aria-label={chrome.fullscreen ? "Exit full screen" : "Full screen"}
          title={chrome.fullscreen ? `Exit full screen (Esc or ${MOD}⇧F)` : `Full screen (${MOD}⇧F)`}
        >
          {chrome.fullscreen ? <ShrinkIcon size={15} /> : <ExpandIcon size={15} />}
        </button>
        <button className="btn" onClick={onDelete} aria-label="Delete note" title="Delete note">
          <TrashIcon size={14} />
        </button>
      </div>
      <div className="note-canvas">
        {note.kind === "markdown" ? (
          <MarkdownEditor initial={note.body} onChange={(body) => queue({ body })} />
        ) : (
          <Suspense fallback={<div className="note-loading">Loading the whiteboard…</div>}>
            <DiagramEditor initial={note.body} onChange={(body) => queue({ body }, 300)} />
          </Suspense>
        )}
      </div>
    </section>
  );
}
