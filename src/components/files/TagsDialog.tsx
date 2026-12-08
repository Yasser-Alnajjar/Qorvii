import { useId, useState } from "react";
import type { FileRow } from "../../lib/api";
import { useTagAdd, useTagRemove, useTags } from "../../lib/files";
import { Modal } from "../Modal";
import { XIcon } from "../icons";

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/** Adds and removes a file's tags. Every change is saved right away. */
export function TagsDialog({ file, onClose }: { file: FileRow; onClose: () => void }) {
  const [tags, setTags] = useState(file.tags);
  const [draft, setDraft] = useState("");
  const all = useTags();
  const add = useTagAdd();
  const remove = useTagRemove();
  const error = add.error ?? remove.error;
  const listId = useId();

  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const offered = (all.data ?? []).filter((t) => !has(t.name));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    if (has(name)) {
      setDraft("");
      return;
    }
    add.mutate(
      { ids: [file.id], name },
      {
        onSuccess: (stored) => {
          setTags((t) => [...t, stored].sort(byName));
          setDraft("");
        },
      },
    );
  }

  return (
    <Modal title="Tags" onClose={onClose}>
      <p className="dialog-text">
        For <strong className="break">{file.name}</strong>. Tags live in Qorvii only.
      </p>
      <div className="tag-editor">
        {tags.length === 0 && <span className="muted small">No tags yet</span>}
        {tags.map((t) => (
          <span key={t} className="tag-chip">
            {t}
            <button
              className="tag-chip-x"
              aria-label={`Remove tag ${t}`}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(
                  { ids: [file.id], name: t },
                  { onSuccess: () => setTags((list) => list.filter((x) => x !== t)) },
                )
              }
            >
              <XIcon size={11} />
            </button>
          </span>
        ))}
      </div>
      <form onSubmit={submit} className="tag-add">
        <input
          className="input"
          value={draft}
          onChange={(e) => {
            add.reset();
            setDraft(e.target.value);
          }}
          placeholder="Add a tag and press Enter"
          maxLength={40}
          list={listId}
          autoFocus
          aria-label="New tag"
        />
        <datalist id={listId}>
          {offered.map((t) => (
            <option key={t.name} value={t.name} />
          ))}
        </datalist>
        <button className="btn" type="submit" disabled={!draft.trim() || add.isPending}>
          Add
        </button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
