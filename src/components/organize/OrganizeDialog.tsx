import { useEffect, useRef, useState } from "react";
import type { OrganizeScope } from "../../lib/api";
import { OrganizePanel } from "./OrganizePanel";

/** The Organize plan in a modal: used from a folder page. */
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
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog organize-dialog"
      aria-labelledby="organize-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <OrganizePanel scope={scope} title={title} variant="dialog" onClose={onClose} onBusyChange={setBusy} />
    </dialog>
  );
}
