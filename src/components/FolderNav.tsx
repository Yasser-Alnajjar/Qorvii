import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import type { Root } from "../lib/api";
import { useAddRoot, useRoots, useWorkspaces } from "../lib/queries";
import { isBusy, markQueued, useIndexStatus } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { FolderPlusIcon } from "./icons";
import { AddFolderDialog } from "./AddFolderDialog";
import { registerTourFlow } from "../lib/tour";

import { t } from "../i18n";
const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item folder-item active" : "nav-item folder-item";

/** The Folders group at the foot of the sidebar. */
export function FolderNav() {
  const { data, isError, error } = useRoots();
  const add = useAddRoot();
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  const [picked, setPicked] = useState<string | null>(null);

  // Settles the tour's wait when the link-to-workspace dialog closes.
  const settle = useRef<((added: boolean) => void) | null>(null);
  const added = useRef(false);

  /** Resolves when the person is done: true if a folder was added. */
  async function addFolder(): Promise<boolean> {
    add.reset();
    const path = await pickFolder();
    if (!path) return false;
    // With workspaces around, offer to link the new folder to one.
    if (workspaces.data?.some((w) => !w.archived)) {
      added.current = false;
      setPicked(path);
      return new Promise((resolve) => {
        settle.current = resolve;
      });
    }
    try {
      const root = await add.mutateAsync(path);
      markQueued(root.id);
      navigate(`/folders/${root.id}`);
      return true;
    } catch {
      return false; // shown below through add.error
    }
  }

  function closePicked() {
    setPicked(null);
    settle.current?.(added.current);
    settle.current = null;
  }

  useEffect(() => registerTourFlow("add-folder", addFolder));

  return (
    <section className="nav-group" aria-labelledby="nav-folders" data-tour="folders">
      <div className="nav-group-title" id="nav-folders">
        {t("Folders")}<button
          className="icon-button"
          aria-label={t("Add folder")}
          title={t("Add folder")}
          onClick={() => void addFolder()}
          disabled={add.isPending}
        >
          <FolderPlusIcon />
        </button>
      </div>

      {isError ? (
        <p className="nav-empty err" title={error.message}>
          {t("Couldn't load folders")}</p>
      ) : data && data.length === 0 ? (
        <button className="nav-empty nav-empty-action" onClick={() => void addFolder()}>
          {t("No folders yet · Add one")}</button>
      ) : (
        data?.map((r) => <FolderLink key={r.id} root={r} />)
      )}

      {add.error && (
        <p className="nav-empty err" role="alert">
          {add.error.message}
        </p>
      )}

      {picked && (
        <AddFolderDialog
          path={picked}
          onClose={closePicked}
          onAdded={() => {
            added.current = true;
          }}
        />
      )}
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
        <span className="mode-badge busy" aria-label={t("Indexing")}>
          <span className="spinner" />
        </span>
      ) : !root.online ? (
        <span className="mode-badge offline">{t("Offline")}</span>
      ) : root.mode === "managed" ? (
        <span className="mode-badge managed">{t("Managed")}</span>
      ) : (
        <span className="mode-badge">{t("Index only")}</span>
      )}
    </NavLink>
  );
}
