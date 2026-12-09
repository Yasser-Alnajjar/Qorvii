import { useId, useState } from "react";
import type { FileRow } from "../../lib/api";
import { dirOf, useAssignFiles, useAssignFolder } from "../../lib/files";
import { useWorkspaces } from "../../lib/queries";
import { plural } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";
import { Checkbox } from "@/components/ui/checkbox";

/** Puts a file, or the whole folder it's in, in a workspace. */
export function AssignDialog({ file, onClose }: { file: FileRow; onClose: () => void }) {
  const { data: workspaces } = useWorkspaces();
  const [choice, setChoice] = useState<number | null>(file.workspace_id);
  const [wholeFolder, setWholeFolder] = useState(false);
  const assignFiles = useAssignFiles();
  const assignFolder = useAssignFolder();
  const pending = assignFiles.isPending || assignFolder.isPending;
  const error = assignFiles.error ?? assignFolder.error;
  const name = useId();

  // Archived workspaces are offered only if the file is already in one.
  const options = (workspaces ?? []).filter((w) => !w.archived || w.id === file.workspace_id);
  const chosenName = options.find((w) => w.id === choice)?.name;

  function save() {
    if (wholeFolder) {
      assignFolder.mutate(
        { rootId: file.root_id, relDir: dirOf(file.rel_path), workspaceId: choice },
        {
          onSuccess: (n) => {
            toast(
              choice === null
                ? `${file.location} is no longer linked · ${plural(n, "file")} changed`
                : `${file.location} is linked to ${chosenName} · ${plural(n, "file")} changed`,
            );
            onClose();
          },
        },
      );
    } else {
      assignFiles.mutate(
        { ids: [file.id], workspaceId: choice },
        { onSuccess: onClose },
      );
    }
  }

  return (
    <Modal title="Workspace" onClose={onClose}>
      <p className="dialog-text">
        For <strong className="break">{file.name}</strong>
      </p>
      <div className="choice-list" role="radiogroup" aria-label="Workspace">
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
            {w.archived && <span className="muted small">Archived</span>}
          </label>
        ))}
        <label className="choice">
          <input
            type="radio"
            name={name}
            checked={choice === null}
            onChange={() => setChoice(null)}
          />
          <span className="ws-dot hollow" />
          <span className="choice-label muted">No workspace</span>
        </label>
      </div>

      <label className="check-row">
        <Checkbox checked={wholeFolder} onCheckedChange={(c) => setWholeFolder(c === true)} className="mt-[3px]" />
        <span>
          The whole folder <span className="mono">{file.location}</span>
          <span className="check-hint">
            {choice === null
              ? "Unlinks the folder and clears the workspace from its files."
              : "Its files join now, and files that appear there later join too."}
          </span>
        </span>
      </label>

      {error && (
        <p className="form-error" role="alert">
          {error.message}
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
          disabled={pending || (!wholeFolder && choice === file.workspace_id)}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
