import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import type { NoteKind, NoteSummary, Workspace } from "../lib/api";
import { plural, timeAgo } from "../lib/format";
import { KIND_LABELS, useDeleteNote, useNotes } from "../lib/notes";
import { toast } from "../lib/toast";
import { modKey } from "../lib/search";
import { enterWindowFullscreen, leaveWindowFullscreen } from "../lib/windowFullscreen";
import { Modal } from "../components/Modal";
import { NoteEditor } from "../components/notes/NoteEditor";
import { NewNoteDialog } from "../components/notes/NewNoteDialog";
import { DiagramIcon, NoteIcon, PlusIcon } from "../components/icons";

import { t } from "../i18n";
type KindFilter = "all" | NoteKind;
const FILTERS: { id: KindFilter; label: string }[] = [
  { id: "all", label: t("All") },
  { id: "markdown", label: KIND_LABELS.markdown },
  { id: "diagram", label: KIND_LABELS.diagram },
];

const LIST_KEY = "qorvii.notes.list";

function loadListOpen() {
  try {
    return localStorage.getItem(LIST_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * A workspace's Notes tab: Markdown notes and diagrams, a list on the left and
 * the open note on the right. Only this workspace's notes, and new ones start in it.
 */
export function NotesView({ workspace }: { workspace: Workspace }) {
  const notes = useNotes();
  const del = useDeleteNote();
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [listOpen, setListOpen] = useState(loadListOpen);
  const [fullscreen, setFullscreen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // A note opened from search: show it, whatever the filters hid.
  const state = location.state as { openNote?: number } | null;
  const openNote = state?.openNote;
  const [handledNote, setHandledNote] = useState<number | undefined>(undefined);
  if (openNote !== handledNote) {
    setHandledNote(openNote);
    if (openNote !== undefined) {
      setSelected(openNote);
      setFilter("all");
      setQuery("");
    }
  }
  // Clear it, so opening the same note from search again works.
  useEffect(() => {
    if (openNote !== undefined) navigate(location.pathname, { replace: true, state: null });
  }, [openNote, location.pathname, navigate]);

  function toggleList() {
    const next = !listOpen;
    setListOpen(next);
    // Hiding it for full screen is temporary; only the user's own choice is kept.
    if (!fullscreen) {
      try {
        localStorage.setItem(LIST_KEY, next ? "1" : "0");
      } catch {
        /* the choice just won't be remembered */
      }
    }
  }

  // Full screen: the app's sidebar and the page title go, the window fills the
  // screen, and the notes list closes. Everything comes back on exit.
  const listBeforeFullscreen = useRef(true);
  function toggleFullscreen() {
    if (fullscreen) {
      setListOpen(listBeforeFullscreen.current);
    } else {
      listBeforeFullscreen.current = listOpen;
      setListOpen(false);
    }
    setFullscreen(!fullscreen);
  }

  useEffect(() => {
    if (!fullscreen) return;
    document.documentElement.dataset.focus = "notes";
    let changed = false;
    let stopped = false;
    void enterWindowFullscreen().then((c) => {
      changed = c;
      if (stopped && c) void leaveWindowFullscreen();
    });
    return () => {
      stopped = true;
      delete document.documentElement.dataset.focus;
      if (changed) void leaveWindowFullscreen();
    };
  }, [fullscreen]);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key.toLowerCase() === "f" && modKey(e) && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === "Escape" && fullscreen && !e.defaultPrevented) {
      const t = e.target;
      const busy =
        t instanceof HTMLElement &&
        (t.isContentEditable ||
          t instanceof HTMLTextAreaElement ||
          t instanceof HTMLInputElement ||
          !!t.closest(".excalidraw, dialog"));
      if (!busy) toggleFullscreen();
    }
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const all = useMemo(
    () => (notes.data ?? []).filter((n) => n.workspace_id === workspace.id),
    [notes.data, workspace],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (n) =>
        (filter === "all" || n.kind === filter) &&
        (!q || n.title.toLowerCase().includes(q) || n.preview.toLowerCase().includes(q)),
    );
  }, [all, filter, query]);

  // The open note, or the newest one, unless it was just deleted.
  const openId = all.some((n) => n.id === selected) ? selected : (all[0]?.id ?? null);
  const toDelete = all.find((n) => n.id === deleting);

  return (
    <>
      <div className="notes-embed-bar">
        <span className="muted">{notes.data ? plural(all.length, "note") : "…"}</span>
        <button className="btn primary" onClick={() => setCreating(true)}>
          <PlusIcon size={14} />
          {t("New note")}</button>
      </div>
      <div className="notes-embed">
        {notes.isError ? (
          <div className="empty-state inset">{notes.error.message}</div>
        ) : notes.isPending ? null : all.length === 0 ? (
          <div className="empty-state inset">
            {t("No notes in {name} yet. Make a document, import .md files, or draw a diagram.", { name: workspace.name })}
            <div style={{ marginTop: 14 }}>
              <button className="btn primary" onClick={() => setCreating(true)}>
                <PlusIcon size={14} />
                {t("New note")}</button>
            </div>
          </div>
        ) : (
          <div className="notes-view">
            {listOpen && (
            <aside className="note-list">
              <input
                className="input"
                placeholder={t("Search notes")}
                aria-label={t("Search notes")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="segmented" role="tablist" aria-label={t("Type")}>
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    role="tab"
                    aria-selected={filter === f.id}
                    className={filter === f.id ? "active" : undefined}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {/* Keyed on the pickers (not the search box), so a new filter replays the entrance. */}
              <div key={filter} className="note-items" role="listbox" aria-label={t("Notes")}>
                {shown.length === 0 && <p className="muted small note-none">{t("No note matches.")}</p>}
                {shown.map((n) => (
                  <NoteItem
                    key={n.id}
                    note={n}
                    active={n.id === openId}
                    onOpen={() => setSelected(n.id)}
                  />
                ))}
              </div>
            </aside>
            )}
            {openId !== null && (
              <NoteEditor
                key={openId}
                id={openId}
                onDelete={() => setDeleting(openId)}
                chrome={{
                  listOpen,
                  onToggleList: toggleList,
                  fullscreen,
                  onToggleFullscreen: toggleFullscreen,
                }}
              />
            )}
          </div>
        )}
      </div>

      {creating && (
        <NewNoteDialog
          workspaceId={workspace.id}
          onClose={() => setCreating(false)}
          onCreated={(n) => {
            setSelected(n.id);
            setFilter("all");
            setQuery("");
          }}
        />
      )}
      {toDelete && (
        <Modal title={t("Delete “{title}”?", { title: toDelete.title })} onClose={() => setDeleting(null)}>
          <p className="muted" style={{ margin: 0 }}>
            {t("The note is removed for good.")}</p>
          <div className="dialog-actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              {t("Cancel")}</button>
            <button
              className="btn danger"
              disabled={del.isPending}
              onClick={() =>
                del.mutate(toDelete.id, {
                  onSuccess: () => setDeleting(null),
                  onError: (e) => toast(e.message, { error: true }),
                })
              }
            >
              {t("Delete")}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function NoteItem({
  note,
  active,
  onOpen,
}: {
  note: NoteSummary;
  active: boolean;
  onOpen: () => void;
}) {
  const Icon = note.kind === "markdown" ? NoteIcon : DiagramIcon;
  return (
    <button role="option" aria-selected={active} className={active ? "note-item active" : "note-item"} onClick={onOpen}>
      <Icon size={15} />
      <span className="note-item-text">
        <strong>{note.title}</strong>
        <span>{note.preview || (note.kind === "diagram" ? t("Diagram") : t("Empty note"))}</span>
        <em>{timeAgo(note.updated_at)}</em>
      </span>
    </button>
  );
}
