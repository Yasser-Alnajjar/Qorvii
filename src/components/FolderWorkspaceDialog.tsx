import { useId, useState } from "react";
import type { Root } from "../lib/api";
import { useAssignFolder } from "../lib/files";
import { useWorkspaces } from "../lib/queries";
import { plural } from "../lib/format";
import { toast } from "../lib/toast";
import { Modal } from "./Modal";

/** Links an added folder (as a whole) to a workspace, or unlinks it. */
export function FolderWorkspaceDialog({ root, onClose }: { root: Root; onClose: () => void }) {
  const { data: workspaces } = useWorkspaces();
  const [choice, setChoice] = useState<number | null>(root.workspace_id);
  const assign = useAssignFolder();
  const name = useId();

  // Archived workspaces are offered only if the folder is already in one.
  const options = (workspaces ?? []).filter((w) => !w.archived || w.id === root.workspace_id);
  const chosenName = options.find((w) => w.id === choice)?.name;

  function save() {
    assign.mutate(
      { rootId: root.id, relDir: "", workspaceId: choice },
      {
        onSuccess: (n) => {
          toast(
            choice === null
              ? `${root.display_path} is no longer linked · ${plural(n, "file")} changed`
              : `${root.display_path} is linked to ${chosenName} · ${plural(n, "file")} changed`,
          );
          onClose();
        },
      },
    );
  }

  return (
    <Modal title="Workspace" onClose={onClose}>
      <p className="dialog-text">
        For <strong className="break mono">{root.display_path}</strong>
      </p>
      <div className="choice-list" role="radiogroup" aria-label="Workspace">
        {options.map((w) => (
          <label key={w.id} className="choice">
            <input
              type="radio"
              name={name}
              checked={choice === w.id}
              onChange={() => setChoice(w.id)}
              data-autofocus={choice === w.id || undefined}
            />
            <span className="ws-dot" style={{ background: w.color ?? "var(--muted)" }} />
            <span className="choice-label">{w.name}</span>
            {w.archived && <span className="muted small">Archived</span>}
          </label>
        ))}
        <label className="choice">
          <input
            type="radio"
            name={name}
            checked={choice === null}
            onChange={() => setChoice(null)}
            data-autofocus={choice === null || undefined}
          />
          <span className="ws-dot hollow" />
          <span className="choice-label muted">No workspace</span>
        </label>
      </div>
      <p className="check-hint">
        {choice === null
          ? "Unlinks the folder and clears the workspace from its files."
          : "Its files join now, and files that appear there later join too. Subfolders linked elsewhere keep their own workspace."}
      </p>

      {assign.error && (
        <p className="form-error" role="alert">
          {assign.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={save}
          disabled={assign.isPending || choice === root.workspace_id}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
