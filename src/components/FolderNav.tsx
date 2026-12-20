import { useEffect, useEffectEvent } from "react";
import { NavLink, useNavigate } from "react-router";
import type { LinkedFolder, Root, Workspace } from "../lib/api";
import { useRoots } from "../lib/queries";
import { useLinkedFolders, useLinkFolder } from "../lib/files";
import { isBusy, markQueued, useIndexStatus } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { toast } from "../lib/toast";
import { FolderPlusIcon } from "./icons";
import { registerTourFlow } from "../lib/tour";

import { t } from "../i18n";
const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item folder-item active" : "nav-item folder-item";

/** The folders linked to the workspace being shown. A folder always belongs to one. */
export function FolderNav({ ws }: { ws: Workspace }) {
  const linked = useLinkedFolders(ws.id);
  const roots = useRoots().data;
  const link = useLinkFolder();
  const navigate = useNavigate();

  /** Resolves when the person is done: true if a folder was linked. */
  async function addFolder(): Promise<boolean> {
    link.reset();
    const path = await pickFolder();
    if (!path) return false;
    try {
      const known = new Set(roots?.map((r) => r.id));
      const l = await link.mutateAsync({ workspaceId: ws.id, path });
      if (!known.has(l.root_id)) markQueued(l.root_id);
      toast(t("{display_path} is linked to {name}", { display_path: l.display_path, name: ws.name }));
      navigate(`/folders/${l.root_id}`);
      return true;
    } catch {
      return false; // shown below through link.error
    }
  }

  // The tour and Overview start the same flow, for the workspace shown now.
  const startAddFolder = useEffectEvent(() => addFolder());
  useEffect(() => registerTourFlow("add-folder", () => startAddFolder()), []);

  return (
    <section className="nav-group" aria-labelledby="nav-folders" data-tour="folders">
      <div className="nav-group-title" id="nav-folders">
        {t("Folders")}
        <button
          className="icon-button"
          aria-label={t("Add folder")}
          title={t("Add folder")}
          onClick={() => void addFolder()}
          disabled={link.isPending}
        >
          <FolderPlusIcon />
        </button>
      </div>

      {linked.isError ? (
        <p className="nav-empty err" title={linked.error.message}>
          {t("Couldn't load folders")}
        </p>
      ) : linked.data && linked.data.length === 0 ? (
        <button className="nav-empty nav-empty-action" onClick={() => void addFolder()}>
          {t("No folders yet · Add one")}
        </button>
      ) : (
        linked.data?.map((l) => <FolderLink key={l.id} link={l} root={roots?.find((r) => r.id === l.root_id)} />)
      )}

      {link.error && (
        <p className="nav-empty err" role="alert">
          {link.error.message}
        </p>
      )}
    </section>
  );
}

function FolderLink({ link, root }: { link: LinkedFolder; root: Root | undefined }) {
  const status = useIndexStatus(link.root_id);
  const name = link.display_path.split(/[\\/]/).filter(Boolean).pop() ?? link.display_path;
  return (
    <NavLink to={`/folders/${link.root_id}`} className={navClass} title={link.path}>
      <span className={root && !root.online ? "nav-label offline" : "nav-label"}>{name}</span>
      {isBusy(status) ? (
        <span className="mode-badge busy" aria-label={t("Indexing")}>
          <span className="spinner" />
        </span>
      ) : root && !root.online ? (
        <span className="mode-badge offline">{t("Offline")}</span>
      ) : root?.mode === "managed" ? (
        <span className="mode-badge managed">{t("Managed")}</span>
      ) : (
        <span className="mode-badge">{t("Index only")}</span>
      )}
    </NavLink>
  );
}
