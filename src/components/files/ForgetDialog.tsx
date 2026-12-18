import type { FileRow } from "../../lib/api";
import { useForgetFiles } from "../../lib/files";
import { missingFor } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";

/** Confirms forgetting a file that is gone, instead of waiting for it to age out. */
export function ForgetDialog({ file, onClose }: { file: FileRow; onClose: () => void }) {
  const forget = useForgetFiles();

  return (
    <Modal title="Forget this file?" onClose={onClose}>
      <p className="dialog-text">
        <span className="mono break">
          {file.location} · {file.name}
        </span>
      </p>
      <p className="dialog-text">
        {file.missing_since ? `${missingFor(file.missing_since)}. ` : ""}
        Qorvii drops it from the list now, with its workspace, tags and pin, instead of keeping it in case it comes
        back. Nothing on disk changes. If a file with this name appears again, it is indexed as a new file.
      </p>
      {forget.error && (
        <p className="form-error" role="alert">
          {forget.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Cancel
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={forget.isPending}
          onClick={() =>
            forget.mutate([file.id], {
              onSuccess: () => {
                toast(`${file.name} is forgotten`);
                onClose();
              },
            })
          }
        >
          Forget
        </button>
      </div>
    </Modal>
  );
}
