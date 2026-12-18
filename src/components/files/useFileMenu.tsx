import { useCallback, useState } from "react";
import type { FileRow } from "../../lib/api";
import { AssignDialog } from "./AssignDialog";
import { FileMenu, type DialogState, type MenuState } from "./FileMenu";
import { TagsDialog } from "./TagsDialog";
import { IgnoreDialog } from "./IgnoreDialog";
import { ForgetDialog } from "./ForgetDialog";

/**
 * The per-file actions: a menu at a point, plus the dialogs it opens.
 * Render `node` once and call `open` from a row's ⋯ button or right-click.
 */
export function useFileMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const node = (
    <>
      {menu && (
        <FileMenu
          {...menu}
          onClose={() => setMenu(null)}
          onDialog={(kind) => setDialog({ kind, file: menu.file })}
        />
      )}
      {dialog?.kind === "assign" && <AssignDialog file={dialog.file} onClose={() => setDialog(null)} />}
      {dialog?.kind === "tags" && <TagsDialog file={dialog.file} onClose={() => setDialog(null)} />}
      {dialog?.kind === "forget" && <ForgetDialog file={dialog.file} onClose={() => setDialog(null)} />}
      {(dialog?.kind === "ignore-file" || dialog?.kind === "ignore-folder") && (
        <IgnoreDialog
          file={dialog.file}
          folder={dialog.kind === "ignore-folder"}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
  const open = useCallback((file: FileRow, x: number, y: number) => setMenu({ file, x, y }), []);
  return { node, open };
}

