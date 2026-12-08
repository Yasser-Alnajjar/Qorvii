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

/** Every script from the script folders, and saved commands. */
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
        toast(`Scripts in ${f.display_path} will show here`);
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
            <h1>Script library</h1>
            <p>
              {scripts.data
                ? `${plural(list.length, "script")} from ${plural(folderList.length, "script folder")}`
                : "…"}
            </p>
          </div>
          <button
            className="btn"
            onClick={() =>
              refresh.mutate(undefined, {
                onSuccess: (s) => toast(`Read ${plural(s.headers_read, "header")} · ${plural(s.scripts, "script")}`),
                onError: (e) => toast(e.message, { error: true }),
              })
            }
            disabled={refresh.isPending}
            title="Read script headers again"
          >
            <RefreshIcon size={14} />
            Refresh
          </button>
          <button className="btn" onClick={() => setEditing("new")}>
            <PlusIcon size={14} />
            New command
          </button>
          <button className="btn primary" onClick={add} disabled={addFolder.isPending}>
            <FolderPlusIcon />
            Add script folder
          </button>
        </div>
        {folderList.length > 0 && (
          <div className="script-folders" aria-label="Script folders">
            {folderList.map((f) => (
              <span key={f.id} className="script-folder mono" title={f.path}>
                {f.display_path}
                <span className="count">{f.script_count}</span>
                <button
                  aria-label={`Stop using ${f.display_path} for scripts`}
                  title="Stop using this folder for scripts. Nothing on disk changes."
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
            {folderList.length === 0 ? (
              <>
                Add a script folder: each <code>.py</code>, <code>.js</code>, <code>.sh</code> and{" "}
                <code>.ps1</code> file in it becomes a script you can run here. A header like{" "}
                <code># @param: HOST</code> adds a field for it.
              </>
            ) : (
              "No scripts in your script folders yet. Files appear here as soon as they're saved."
            )}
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
        <Modal title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <p className="muted" style={{ margin: 0 }}>
            The saved command is removed. Nothing else changes.
          </p>
          {del.error && <p className="form-error">{del.error.message}</p>}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              className="btn danger"
              disabled={del.isPending}
              onClick={() => del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
