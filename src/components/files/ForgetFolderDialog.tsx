import { useForgetFolder } from "../../lib/files";
import { plural } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";

import { t } from "../../i18n";
/** Confirms forgetting the missing files of a folder and everything under it. */
export function ForgetFolderDialog({
  rootId,
  relDir,
  name,
  missing,
  onClose,
}: {
  rootId: number;
  relDir: string;
  name: string;
  missing: number;
  onClose: () => void;
}) {
  const forget = useForgetFolder();

  return (
    <Modal title={t("Forget {files} in “{name}”?", { files: plural(missing, "missing file"), name })} onClose={onClose}>
      <p className="dialog-text">
        {t("Qorvii drops the files it can’t find in this folder and its subfolders now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.")}</p>
      {forget.error && (
        <p className="form-error" role="alert">
          {forget.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          {t("Cancel")}</button>
        <button
          type="button"
          className="btn danger"
          disabled={forget.isPending}
          onClick={() =>
            forget.mutate(
              { rootId, relDir },
              {
                onSuccess: (n) => {
                  toast(t("Forgot {files}", { files: plural(n, "file") }));
                  onClose();
                },
              },
            )
          }
        >
          {t("Forget")}</button>
      </div>
    </Modal>
  );
}
