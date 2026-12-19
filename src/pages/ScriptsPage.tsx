import { useState } from "react";
import { useLocation } from "react-router";
import type { Script } from "../lib/api";
import { plural } from "../lib/format";
import { pickFolder } from "../lib/pickFolder";
import {
  useAddScriptFolder,
  useDeleteCommand,
  useRefreshScripts,
  useRemoveScriptFolder,
  useScriptFolders,
  useScripts,
} from "../lib/scripts";
import { markQueued } from "../lib/indexer";
import { toast } from "../lib/toast";
import { ScriptsView } from "../components/scripts/ScriptsView";
import { CommandDialog } from "../components/scripts/CommandDialog";
import { Modal } from "../components/Modal";
import { FolderPlusIcon, PlusIcon, RefreshIcon, XIcon } from "../components/icons";

import { t, tx } from "../i18n";
import { PageTitle } from "../components/PageTitle";
/** Every script file in the added folders, and saved commands. */
export function ScriptsPage() {
  const scripts = useScripts();
  const folders = useScriptFolders();
  const addFolder = useAddScriptFolder();
  const removeFolder = useRemoveScriptFolder();
  const refresh = useRefreshScripts();
  const del = useDeleteCommand();
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Script | "new" | null>(null);
  const [deleting, setDeleting] = useState<Script | null>(null);

  // Opened from search with a script to show.
  const location = useLocation();
  const fromSearch = (location.state as { scriptId?: number } | null)?.scriptId;
  const [handled, setHandled] = useState<string | undefined>(undefined);
  if (location.key !== handled) {
    setHandled(location.key);
    if (fromSearch !== undefined) setSelected(fromSearch);
  }

  async function add() {
    const path = await pickFolder();
    if (!path) return;
    addFolder.mutate(path, {
      onSuccess: (f) => {
        markQueued(f.root_id);
        toast(t("{display_path} is a script folder: Organize leaves its files where they are", { display_path: f.display_path }));
      },
      onError: (e) => toast(e.message, { error: true }),
    });
  }

  const list = scripts.data ?? [];
  const folderList = folders.data ?? [];

  return (
    <>
      <header className="page-header">
        <div className="page-header-row">
          <div className="page-header-text">
            <PageTitle>{t("Script library")}</PageTitle>
            <p>
              {scripts.data
                ? t("{scripts} from your folders", { scripts: plural(list.length, "script") })
                : "…"}
            </p>
          </div>
          <button
            className="btn"
            onClick={() =>
              refresh.mutate(undefined, {
                onSuccess: (s) => toast(t("Read {headers} · {scripts}", { headers: plural(s.headers_read, "header"), scripts: plural(s.scripts, "script") })),
                onError: (e) => toast(e.message, { error: true }),
              })
            }
            disabled={refresh.isPending}
            title={t("Read script headers again")}
          >
            <RefreshIcon size={14} />
            {t("Refresh")}</button>
          <button className="btn" onClick={() => setEditing("new")}>
            <PlusIcon size={14} />
            {t("New command")}</button>
          <button
            className="btn primary"
            onClick={add}
            disabled={addFolder.isPending}
            title={t("Keep a folder's scripts in place: Organize won't move files in it")}
          >
            <FolderPlusIcon />
            {t("Add script folder")}</button>
        </div>
        {folderList.length > 0 && (
          <div className="script-folders" aria-label={t("Script folders")}>
            {folderList.map((f) => (
              <span key={f.id} className="script-folder mono" title={f.path}>
                {f.display_path}
                <span className="count">{f.script_count}</span>
                <button
                  aria-label={t("Stop keeping {display_path} as a script folder", { display_path: f.display_path })}
                  title={t("Organize may move its files again. Its scripts stay, and nothing on disk changes.")}
                  onClick={() => removeFolder.mutate(f.id)}
                >
                  <XIcon size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </header>

      <div className="page-body fill flush">
        {scripts.isError ? (
          <div className="empty-state inset">{scripts.error.message}</div>
        ) : scripts.isPending ? null : list.length === 0 ? (
          <div className="empty-state inset">
            {tx("Each {py}, {js}, {sh} and {ps1} file in your folders becomes a script you can run here, as soon as it’s indexed. A header like {header} adds a field for it.", {
              py: <code>.py</code>,
              js: <code>.js</code>,
              sh: <code>.sh</code>,
              ps1: <code>.ps1</code>,
              header: <code># @param: HOST</code>,
            })}
          </div>
        ) : (
          <ScriptsView
            scripts={list}
            showWorkspace
            selectedId={selected}
            onSelect={setSelected}
            onEditCommand={(s) => setEditing(s)}
            onDeleteCommand={(s) => setDeleting(s)}
          />
        )}
      </div>

      {editing && (
        <CommandDialog
          command={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(s) => setSelected(s.id)}
        />
      )}
      {deleting && (
        <Modal title={t("Delete {name}?", { name: deleting.name })} onClose={() => setDeleting(null)}>
          <p className="muted" style={{ margin: 0 }}>
            {t("The saved command is removed. Nothing else changes.")}</p>
          {del.error && <p className="form-error">{del.error.message}</p>}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              {t("Cancel")}</button>
            <button
              className="btn danger"
              disabled={del.isPending}
              onClick={() => del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
            >
              {t("Delete")}</button>
          </div>
        </Modal>
      )}
    </>
  );
}
