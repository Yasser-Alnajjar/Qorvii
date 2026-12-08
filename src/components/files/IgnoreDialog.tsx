import type { FileRow } from "../../lib/api";
import { parentPath, useIgnorePath } from "../../lib/files";
import { markQueued } from "../../lib/indexer";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";

/** Confirms ignoring a file, or the folder it's in, by full path. */
export function IgnoreDialog({
  file,
  folder,
  onClose,
}: {
  file: FileRow;
  folder: boolean;
  onClose: () => void;
}) {
  const ignore = useIgnorePath();
  const path = folder ? parentPath(file.path) : file.path;
  const shown = folder ? file.location : file.name;

  return (
    <Modal title={folder ? "Ignore this folder?" : "Ignore this file?"} onClose={onClose}>
      <p className="dialog-text">
        <span className="mono break">{folder ? shown : `${file.location} · ${shown}`}</span>
      </p>
      <p className="dialog-text">
        {folder
          ? "Qorvii stops indexing this folder and everything inside it, and forgets its files' workspace, tags and pins."
          : "Qorvii stops indexing this file and forgets its workspace, tags and pin."}{" "}
        Nothing on disk changes. To undo, remove the line from the ignore list under the folder's
        Index and mode tab.
      </p>
      {ignore.error && (
        <p className="form-error" role="alert">
          {ignore.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={ignore.isPending}
          onClick={() =>
            ignore.mutate(path, {
              onSuccess: () => {
                markQueued(file.root_id);
                toast(`${shown} is ignored`);
                onClose();
              },
            })
          }
        >
          Ignore
        </button>
      </div>
    </Modal>
  );
}
