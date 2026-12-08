import { useState } from "react";
import type { LinkedFolder, Workspace } from "../../lib/api";
import { useLinkedFolders, usePins, useUnlinkFolder } from "../../lib/files";
import { plural } from "../../lib/format";
import { toast } from "../../lib/toast";
import { FilesView } from "../../components/files/FilesView";
import { PinnedCards } from "../../components/files/PinnedCards";
import { useFileMenu } from "../../components/files/useFileMenu";
import { Modal } from "../../components/Modal";
import { FolderIcon, XIcon } from "../../components/icons";

/** The Files tab: linked folders, pinned files, then every file. */
export function WorkspaceFiles({ ws, onAddFolder }: { ws: Workspace; onAddFolder: () => void }) {
  const menu = useFileMenu();
  const pins = usePins();
  const linked = useLinkedFolders(ws.id);
  const [unlinking, setUnlinking] = useState<LinkedFolder | null>(null);
  const pinned = (pins.data ?? []).filter((f) => f.workspace_id === ws.id);

  return (
    <div className="files-tab">
      {linked.data && linked.data.length > 0 && (
        <div className="linked-folders" aria-label="Linked folders">
          {linked.data.map((l) => (
            <span key={l.id} className="linked-folder" title={`${l.path} · ${plural(l.file_count, "file")}`}>
              <FolderIcon size={13} />
              <span className="mono ellipsis">{l.display_path}</span>
              <button
                className="tag-chip-x"
                aria-label={`Unlink ${l.display_path}`}
                onClick={() => setUnlinking(l)}
              >
                <XIcon size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <PinnedCards files={pinned} openMenu={menu.open} />

      <FilesView
        scope={{ workspace_id: ws.id }}
        showWorkspace={false}
        suggestFor={ws.archived ? undefined : { id: ws.id, name: ws.name }}
        openMenu={menu.open}
        empty={
          <>
            No files in {ws.name} yet.{" "}
            <button className="link-button" onClick={onAddFolder}>
              Add a folder
            </button>{" "}
            to it, or open a folder from the sidebar and choose Workspace… on its files.
          </>
        }
      />

      {menu.node}
      {unlinking && <UnlinkDialog link={unlinking} ws={ws} onClose={() => setUnlinking(null)} />}
    </div>
  );
}

function UnlinkDialog({ link, ws, onClose }: { link: LinkedFolder; ws: Workspace; onClose: () => void }) {
  const unlink = useUnlinkFolder();
  return (
    <Modal title={`Unlink ${link.display_path}?`} onClose={onClose}>
      <p className="dialog-text">
        Its {plural(link.file_count, "file")} leave {ws.name}, and new files there won't join it any
        more. Files you put in another workspace by hand stay there. Nothing on disk changes.
      </p>
      {unlink.error && (
        <p className="form-error" role="alert">
          {unlink.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Cancel
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={unlink.isPending}
          onClick={() =>
            unlink.mutate(link.id, {
              onSuccess: () => {
                toast(`${link.display_path} unlinked`);
                onClose();
              },
            })
          }
        >
          Unlink
        </button>
      </div>
    </Modal>
  );
}
