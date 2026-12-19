import { useId, useState } from "react";
import type { FileRow } from "../../lib/api";
import {
  extBadge,
  useAssignFiles,
  useSetPinnedMany,
  useTagAdd,
  useTagRemove,
  useTags,
} from "../../lib/files";
import { plural } from "../../lib/format";
import { useWorkspaces } from "../../lib/queries";
import { fail } from "../../lib/fileActions";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";
import { PinIcon, XIcon } from "../icons";

import { t, tx } from "../../i18n";
const PREVIEW = 6;

/** What can be done to several selected files at once. Nothing here touches the disk. */
export function BulkInspector({ files, onClose }: { files: FileRow[]; onClose: () => void }) {
  const pin = useSetPinnedMany();
  const [dialog, setDialog] = useState<"workspace" | "tags" | null>(null);
  const ids = files.map((f) => f.id);

  function setPinned(pinned: boolean) {
    pin.mutate(
      { ids, pinned },
      {
        onSuccess: () => toast(t(pinned ? "Pinned {files}" : "Unpinned {files}", { files: plural(ids.length, "file") })),
        onError: fail,
      },
    );
  }

  return (
    <aside className="file-inspector" aria-label={t("{file} selected", { file: plural(files.length, "file") })}>
      <header className="fi-head">
        <h2 className="fi-name">{t("{file} selected", { file: plural(files.length, "file") })}</h2>
        <button className="icon-button" onClick={onClose} aria-label={t("Clear selection")} title={t("Clear selection (Esc)")}>
          <XIcon size={15} />
        </button>
      </header>

      <ul className="fi-bulk-names">
        {files.slice(0, PREVIEW).map((f) => (
          <li key={f.id}>
            <span className="ext-badge mono">{extBadge(f)}</span>
            <span className="ellipsis" title={f.path}>
              {f.name}
            </span>
          </li>
        ))}
        {files.length > PREVIEW && <li className="muted">{t("and {n} more", { n: files.length - PREVIEW })}</li>}
      </ul>

      <div className="fi-actions">
        <button className="btn" onClick={() => setPinned(true)} disabled={pin.isPending}>
          <PinIcon size={13} /> {" "}{t("Pin all")}</button>
        <button className="btn" onClick={() => setPinned(false)} disabled={pin.isPending}>
          {t("Unpin all")}</button>
        <button className="btn" onClick={() => setDialog("workspace")}>
          {t("Workspace…")}</button>
        <button className="btn" onClick={() => setDialog("tags")}>
          {t("Tags…")}</button>
      </div>
      <p className="muted small">{t("Ctrl/⌘-click adds or removes a file. Shift-click selects a range.")}</p>

      {dialog === "workspace" && <BulkWorkspaceDialog files={files} onClose={() => setDialog(null)} />}
      {dialog === "tags" && <BulkTagsDialog files={files} onClose={() => setDialog(null)} />}
    </aside>
  );
}

function BulkWorkspaceDialog({ files, onClose }: { files: FileRow[]; onClose: () => void }) {
  const workspaces = useWorkspaces().data ?? [];
  const assign = useAssignFiles();
  const [choice, setChoice] = useState<number | null | undefined>(undefined);
  const name = useId();
  // Archived workspaces are offered only if a selected file is already in one.
  const inUse = new Set(files.map((f) => f.workspace_id));
  const options = workspaces.filter((w) => !w.archived || inUse.has(w.id));

  return (
    <Modal title={t("Workspace")} onClose={onClose}>
      <p className="dialog-text">
        {t("For")}{" "}{" "}<strong>{plural(files.length, "file")}</strong>
      </p>
      <div className="choice-list" role="radiogroup" aria-label={t("Workspace")}>
        {options.map((w) => (
          <label key={w.id} className="choice">
            <input type="radio" name={name} checked={choice === w.id} onChange={() => setChoice(w.id)} />
            <span className="ws-dot" style={{ background: w.color ?? "var(--muted)" }} />
            <span className="choice-label">{w.name}</span>
            {w.archived && <span className="muted small">{t("Archived")}</span>}
          </label>
        ))}
        <label className="choice">
          <input type="radio" name={name} checked={choice === null} onChange={() => setChoice(null)} />
          <span className="ws-dot hollow" />
          <span className="choice-label muted">{t("No workspace")}</span>
        </label>
      </div>
      {assign.error && (
        <p className="form-error" role="alert">
          {assign.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          {t("Cancel")}</button>
        <button
          type="button"
          className="btn primary"
          disabled={choice === undefined || assign.isPending}
          onClick={() =>
            assign.mutate(
              { ids: files.map((f) => f.id), workspaceId: choice ?? null },
              {
                onSuccess: (n) => {
                  toast(t("{files} updated", { files: plural(n, "file") }));
                  onClose();
                },
              },
            )
          }
        >
          {t("Save")}</button>
      </div>
    </Modal>
  );
}

function BulkTagsDialog({ files, onClose }: { files: FileRow[]; onClose: () => void }) {
  const ids = files.map((f) => f.id);
  const all = useTags();
  const add = useTagAdd();
  const remove = useTagRemove();
  const [draft, setDraft] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const listId = useId();
  const error = add.error ?? remove.error;

  // Tags on any selected file, with how many of them carry each.
  const counts = new Map<string, number>();
  for (const f of files) for (const t of f.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  for (const t of added) counts.set(t, files.length);
  for (const t of removed) counts.delete(t);
  const tags = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: "base" }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    add.mutate(
      { ids, name },
      {
        onSuccess: (stored) => {
          setAdded((a) => [...a, stored]);
          setRemoved((r) => r.filter((x) => x !== stored));
          setDraft("");
        },
      },
    );
  }

  return (
    <Modal title={t("Tags")} onClose={onClose}>
      <p className="dialog-text">
        {tx("For {files}. Adding puts the tag on all of them; ✕ takes it off all of them.", { files: <strong>{plural(files.length, "file")}</strong> })}
      </p>
      <div className="tag-editor">
        {tags.length === 0 && <span className="muted small">{t("No tags yet")}</span>}
        {tags.map(([tag, n]) => (
          <span key={tag} className="tag-chip" title={n === files.length ? t("On every selected file") : t("On {n} of {total}", { n, total: files.length })}>
            {tag}
            {n < files.length && <span className="muted"> {n}/{files.length}</span>}
            <button
              className="tag-chip-x"
              aria-label={t("Remove tag {tag} from all", { tag })}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(
                  { ids, name: tag },
                  {
                    onSuccess: () => {
                      setRemoved((r) => [...r, tag]);
                      setAdded((a) => a.filter((x) => x !== tag));
                    },
                  },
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
          placeholder={t("Add a tag to all and press Enter")}
          maxLength={40}
          list={listId}
          autoFocus
          aria-label={t("New tag")}
        />
        <datalist id={listId}>
          {(all.data ?? []).map((t) => (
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
