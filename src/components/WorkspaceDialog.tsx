import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Workspace } from "../lib/api";
import { useCreateWorkspace, useUpdateWorkspace, useWorkspaces } from "../lib/queries";
import { nextColor, WORKSPACE_COLORS } from "../lib/workspace";

import { t } from "../i18n";
type Props = {
  /** Edit this workspace; leave out to create one. */
  workspace?: Workspace;
  onClose: () => void;
  onSaved?: (ws: Workspace) => void;
};

/** Create or edit a workspace: name and colour. Env has its own tab. */
export function WorkspaceDialog({ workspace, onClose, onSaved }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const all = useWorkspaces().data ?? [];
  const [name, setName] = useState(workspace?.name ?? "");
  const [color, setColor] = useState(
    () => workspace?.color ?? nextColor(all.map((w) => w.color)),
  );
  const create = useCreateWorkspace();
  const update = useUpdateWorkspace();
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const nameId = useId();
  const errorId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const trimmed = name.trim();
  const clash = all.find(
    (w) => w.id !== workspace?.id && w.name.localeCompare(trimmed, undefined, { sensitivity: "base" }) === 0,
  );
  const localError = clash
    ? clash.archived
      ? t("An archived workspace named “{name}” already exists", { name: clash.name })
      : t("A workspace named “{name}” already exists", { name: clash.name })
    : null;
  const shownError = localError ?? error?.message;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || clash || pending) return;
    const done = { onSuccess: (ws: Workspace) => { onSaved?.(ws); onClose(); } };
    if (workspace) {
      update.mutate({ id: workspace.id, patch: { name: trimmed, color } }, done);
    } else {
      create.mutate({ name: trimmed, color }, done);
    }
  }

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={`${nameId}-title`}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form onSubmit={submit}>
        <h2 id={`${nameId}-title`}>{workspace ? t("Edit workspace") : t("New workspace")}</h2>

        <label className="field" htmlFor={nameId}>
          {t("Name")}</label>
        <input
          id={nameId}
          className="input"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            create.reset();
            update.reset();
          }}
          placeholder={t("e.g. Falcon Logistics")}
          maxLength={60}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!shownError}
          aria-describedby={shownError ? errorId : undefined}
        />

        <span className="field">{t("Colour")}</span>
        <div className="swatches" role="radiogroup" aria-label={t("Colour")}>
          {WORKSPACE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              className="swatch"
              style={{ background: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>

        {shownError && (
          <p className="form-error" id={errorId} role="alert">
            {shownError}
          </p>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}</button>
          <button type="submit" className="btn primary" disabled={!trimmed || !!clash || pending}>
            {workspace ? t("Save") : t("Create")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
