import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { useAddRoot, useRoots, useWorkspaces } from "../lib/queries";
import { useLinkFolder } from "../lib/files";
import { markQueued } from "../lib/indexer";
import { toast } from "../lib/toast";
import { Modal } from "./Modal";

import { t } from "../i18n";
/** After a folder is picked from the sidebar: add it, optionally linked to a workspace. */
export function AddFolderDialog({
  path,
  onClose,
  onAdded,
}: {
  path: string;
  onClose: () => void;
  /** Called before onClose when the folder was added or linked. */
  onAdded?: () => void;
}) {
  const { data: workspaces } = useWorkspaces();
  const roots = useRoots();
  const add = useAddRoot();
  const link = useLinkFolder();
  const navigate = useNavigate();
  const [choice, setChoice] = useState<number | null>(null);
  const name = useId();

  const options = (workspaces ?? []).filter((w) => !w.archived);
  const pending = add.isPending || link.isPending;
  const error = add.error ?? link.error;

  function save() {
    if (pending) return;
    if (choice === null) {
      add.mutate(path, {
        onSuccess: (root) => {
          markQueued(root.id);
          navigate(`/folders/${root.id}`);
          onAdded?.();
          onClose();
        },
      });
      return;
    }
    const known = new Set(roots.data?.map((r) => r.id));
    const ws = options.find((w) => w.id === choice);
    link.mutate(
      { workspaceId: choice, path },
      {
        onSuccess: (l) => {
          if (!known.has(l.root_id)) markQueued(l.root_id);
          toast(t("{path} is linked to {name}", { path: l.display_path, name: ws?.name ?? t("the workspace") }));
          navigate(`/folders/${l.root_id}`);
          onAdded?.();
          onClose();
        },
      },
    );
  }

  return (
    <Modal title={t("Add folder")} onClose={onClose}>
      <p className="dialog-text">
        <strong className="break mono">{path}</strong>
      </p>
      <span className="field">{t("Link to workspace")}</span>
      <div className="choice-list" role="radiogroup" aria-label={t("Workspace")}>
        <label className="choice">
          <input
            type="radio"
            name={name}
            checked={choice === null}
            onChange={() => setChoice(null)}
            data-autofocus
          />
          <span className="ws-dot hollow" />
          <span className="choice-label muted">{t("No workspace")}</span>
        </label>
        {options.map((w) => (
          <label key={w.id} className="choice">
            <input
              type="radio"
              name={name}
              checked={choice === w.id}
              onChange={() => setChoice(w.id)}
            />
            <span className="ws-dot" style={{ background: w.color ?? "var(--muted)" }} />
            <span className="choice-label">{w.name}</span>
          </label>
        ))}
      </div>
      {choice !== null && (
        <p className="check-hint">{t("Its files join now, and files that appear there later join too.")}</p>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          {t("Cancel")}</button>
        <button type="button" className="btn primary" onClick={save} disabled={pending}>
          {choice === null ? t("Add") : t("Add & link")}
        </button>
      </div>
    </Modal>
  );
}
