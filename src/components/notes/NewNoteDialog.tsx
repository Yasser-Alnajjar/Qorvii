import { useId, useRef, useState, type FormEvent } from "react";
import type { Note, NoteKind } from "../../lib/api";
import { readMarkdownFiles, useCreateNote } from "../../lib/notes";
import { Modal } from "../Modal";
import { DiagramIcon, NoteIcon, UploadIcon } from "../icons";

import { t } from "../../i18n";
const KINDS: {
  kind: NoteKind;
  name: string;
  hint: string;
  Icon: typeof NoteIcon;
}[] = [
  {
    kind: "markdown",
    name: t("Document"),
    hint: t(
      "Write like in Word: headings, lists and tables. Or import .md files.",
    ),
    Icon: NoteIcon,
  },
  {
    kind: "diagram",
    name: t("Diagram"),
    hint: t("A free whiteboard: shapes, arrows, text and sketches."),
    Icon: DiagramIcon,
  },
];

/** Pick what to make, then name it. Markdown files can be imported instead. */
export function NewNoteDialog({
  onClose,
  onCreated,
  workspaceId,
}: {
  onClose: () => void;
  onCreated: (first: Note) => void;
  /** The workspace new notes go in. */
  workspaceId: number;
}) {
  const create = useCreateNote();
  const [kind, setKind] = useState<NoteKind>("markdown");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = title.trim();
    if (!name || busy) return;
    setError(null);
    create.mutate(
      { title: name, kind, workspace_id: workspaceId },
      {
        onSuccess: (n) => (onCreated(n), onClose()),
        onError: (err) => setError(err.message),
      },
    );
  }

  async function importFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    if (files.length === 0) return;
    setError(null);
    setBusy(true);
    try {
      const notes = await readMarkdownFiles(files);
      if (notes.length === 0) {
        setError(t("Pick Markdown files (.md, .markdown or .txt)"));
        return;
      }
      const made: Note[] = [];
      for (const n of notes) {
        made.push(
          await create.mutateAsync({
            title: n.title,
            kind: "markdown",
            body: n.body,
            workspace_id: workspaceId,
          }),
        );
      }
      onCreated(made[0]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t("New note")} onClose={onClose} className="new-note-dialog">
      <form onSubmit={submit}>
        <div
          className="kind-grid"
          role="radiogroup"
          aria-label={t("Note type")}
        >
          {KINDS.map(({ kind: k, name, hint, Icon }) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className="kind-card"
              onClick={() => setKind(k)}
            >
              <span className="kind-icon">
                <Icon size={20} />
              </span>
              <strong>{name}</strong>
              <span>{hint}</span>
            </button>
          ))}
        </div>

        <label className="field" htmlFor={titleId}>
          {t("Title")}
        </label>
        <input
          id={titleId}
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            kind === "markdown"
              ? t("e.g. Meeting notes")
              : t("e.g. System overview")
          }
          maxLength={200}
          autoComplete="off"
          data-autofocus
        />

        {error && <p className="form-error">{error}</p>}

        <div className="dialog-actions">
          {kind === "markdown" && (
            <>
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                accept=".md,.markdown,.mdown,.mkd,.mdx,.txt,text/markdown,text/plain"
                onChange={(e) => importFiles(e.target.files)}
              />
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                title={t("Each file becomes its own note")}
              >
                <UploadIcon size={14} />
                {t("Import .md files")}
              </button>
              <span className="spacer" />
            </>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button
            className="btn primary"
            disabled={!title.trim() || busy || create.isPending}
          >
            {t("Create")} {kind === "markdown" ? "note" : "diagram"}
          </button>
        </div>
        {busy && <p className="muted small">{t("Importing…")}</p>}
      </form>
    </Modal>
  );
}
