import { useState } from "react";
import { NavLink, useNavigate } from "react-router";
import type { Root } from "../lib/api";
import { useAddRoot, useRoots, useWorkspaces } from "../lib/queries";
import { isBusy, markQueued, useIndexStatus } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { FolderPlusIcon } from "./icons";
import { AddFolderDialog } from "./AddFolderDialog";

const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item folder-item active" : "nav-item folder-item";

/** The Folders group at the foot of the sidebar. */
export function FolderNav() {
  const { data, isError, error } = useRoots();
  const add = useAddRoot();
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  const [picked, setPicked] = useState<string | null>(null);

  async function addFolder() {
    add.reset();
    const path = await pickFolder();
    if (!path) return;
    // With workspaces around, offer to link the new folder to one.
    if (workspaces.data?.some((w) => !w.archived)) {
      setPicked(path);
      return;
    }
    add.mutate(path, {
      onSuccess: (root) => {
        markQueued(root.id);
        navigate(`/folders/${root.id}`);
      },
    });
  }

  return (
    <section className="nav-group" aria-labelledby="nav-folders">
      <div className="nav-group-title" id="nav-folders">
        Folders
        <button
          className="icon-button"
          aria-label="Add folder"
          title="Add folder"
          onClick={addFolder}
          disabled={add.isPending}
        >
          <FolderPlusIcon />
        </button>
      </div>

      {isError ? (
        <p className="nav-empty err" title={error.message}>
          Couldn't load folders
        </p>
      ) : data && data.length === 0 ? (
        <button className="nav-empty nav-empty-action" onClick={addFolder}>
          No folders yet · Add one
        </button>
      ) : (
        data?.map((r) => <FolderLink key={r.id} root={r} />)
      )}

      {add.error && (
        <p className="nav-empty err" role="alert">
          {add.error.message}
        </p>
      )}

      {picked && <AddFolderDialog path={picked} onClose={() => setPicked(null)} />}
    </section>
  );
}

function FolderLink({ root }: { root: Root }) {
  const status = useIndexStatus(root.id);
  return (
    <NavLink to={`/folders/${root.id}`} className={navClass} title={root.path}>
      <span className={root.online ? "nav-label" : "nav-label offline"}>
        {root.name}
      </span>
      {isBusy(status) ? (
        <span className="mode-badge busy" aria-label="Indexing">
          <span className="spinner" />
        </span>
      ) : !root.online ? (
        <span className="mode-badge offline">Offline</span>
      ) : root.mode === "managed" ? (
        <span className="mode-badge managed">Managed</span>
      ) : (
        <span className="mode-badge">Index only</span>
      )}
    </NavLink>
  );
}
