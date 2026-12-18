import { useState } from "react";
import { Link } from "react-router";
import type { LinkedFolder, Root, Workspace } from "../../lib/api";
import { useLinkedFolders, usePins, useUnlinkFolder } from "../../lib/files";
import { isBusy, useIndexStatus } from "../../lib/indexer";
import { useRoots } from "../../lib/queries";
import { plural } from "../../lib/format";
import { toast } from "../../lib/toast";
import { FilesView } from "../../components/files/FilesView";
import { PinnedCards } from "../../components/files/PinnedCards";
import { useFileMenu } from "../../components/files/useFileMenu";
import { Modal } from "../../components/Modal";
import { FolderIcon, FolderPlusIcon, XIcon } from "../../components/icons";

/** The Files tab: linked folders, pinned files, then every file. */
export function WorkspaceFiles({ ws, onAddFolder }: { ws: Workspace; onAddFolder: () => void }) {
  const menu = useFileMenu();
  const pins = usePins();
  const linked = useLinkedFolders(ws.id);
  const roots = useRoots().data;
  const [unlinking, setUnlinking] = useState<LinkedFolder | null>(null);
  const pinned = (pins.data ?? []).filter((f) => f.workspace_id === ws.id);

  return (
    <div className="files-tab">
      {linked.data && linked.data.length > 0 && (
        <div className="folder-cards" role="list" aria-label="Linked folders">
          {linked.data.map((l) => (
            <FolderCard
              key={l.id}
              link={l}
              root={roots?.find((r) => r.id === l.root_id)}
              onUnlink={() => setUnlinking(l)}
            />
          ))}
          <button className="folder-card folder-card-add" onClick={onAddFolder}>
            <FolderPlusIcon size={15} /> Link folder
          </button>
        </div>
      )}

      <PinnedCards files={pinned} openMenu={menu.open} />

      <FilesView
        scope={{ workspace_id: ws.id }}
        showWorkspace={false}
        groupable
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

/** One linked folder: where it is, how it's used, and whether it can be reached. */
function FolderCard({ link, root, onUnlink }: { link: LinkedFolder; root: Root | undefined; onUnlink: () => void }) {
  const status = useIndexStatus(link.root_id);
  const badge = isBusy(status) ? (
    <span className="mode-badge busy" aria-label="Indexing">
      <span className="spinner" />
    </span>
  ) : root && !root.online ? (
    <span className="mode-badge offline">Offline</span>
  ) : root?.mode === "managed" ? (
    <span className="mode-badge managed">Managed</span>
  ) : root ? (
    <span className="mode-badge">Index only</span>
  ) : null;

  return (
    <div className="folder-card" role="listitem">
      <Link to={`/folders/${link.root_id}`} className="folder-card-main" title={`Open ${link.path}`}>
        <span className="folder-card-top">
          <FolderIcon size={14} />
          <span className="mono ellipsis">{link.display_path}</span>
        </span>
        <span className="folder-card-sub">
          {plural(link.file_count, "file")}
          {badge}
        </span>
      </Link>
      <button className="tag-chip-x" aria-label={`Unlink ${link.display_path}`} title="Unlink from this workspace" onClick={onUnlink}>
        <XIcon size={11} />
      </button>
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
