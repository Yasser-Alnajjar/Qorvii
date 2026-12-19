import { useState } from "react";
import type { OrganizeScope } from "../../lib/api";
import { Modal } from "../Modal";
import { OrganizePanel } from "./OrganizePanel";

/** The Organize plan in a modal: used from a folder page. It stays open while a batch is applied. */
export function OrganizeDialog({
  scope,
  title,
  onClose,
}: {
  scope: OrganizeScope;
  /** What is organized: a folder path or a workspace name. */
  title: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal className="organize-dialog" labelledBy="organize-title" onClose={onClose} busy={busy}>
      <OrganizePanel scope={scope} title={title} variant="dialog" onClose={onClose} onBusyChange={setBusy} />
    </Modal>
  );
}
