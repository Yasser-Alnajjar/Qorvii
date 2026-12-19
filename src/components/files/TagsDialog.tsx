import { useId, useState } from "react";
import type { FileRow } from "../../lib/api";
import { useTagAdd, useTagRemove, useTags } from "../../lib/files";
import { Modal } from "../Modal";
import { XIcon } from "../icons";

import { t, tx } from "../../i18n";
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
    <Modal title={t("Tags")} onClose={onClose}>
      <p className="dialog-text">
        {tx("For {name}. Tags live in Qorvii only.", { name: <strong className="break">{file.name}</strong> })}
      </p>
      <div className="tag-editor">
        {tags.length === 0 && <span className="muted small">{t("No tags yet")}</span>}
        {tags.map((tag) => (
          <span key={tag} className="tag-chip">
            {tag}
            <button
              className="tag-chip-x"
              aria-label={t("Remove tag {tag}", { tag })}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(
                  { ids: [file.id], name: tag },
                  { onSuccess: () => setTags((list) => list.filter((x) => x !== tag)) },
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
          placeholder={t("Add a tag and press Enter")}
          maxLength={40}
          list={listId}
          autoFocus
          aria-label={t("New tag")}
        />
        <datalist id={listId}>
          {offered.map((t) => (
            <option key={t.name} value={t.name} />
          ))}
        </datalist>
        <button className="btn" type="submit" disabled={!draft.trim() || add.isPending}>
          {t("Add")}</button>
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={onClose}>
          {t("Done")}</button>
      </div>
    </Modal>
  );
}
