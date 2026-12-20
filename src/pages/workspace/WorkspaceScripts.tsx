import { useState } from "react";
import { useLocation } from "react-router";
import type { Script, Workspace } from "../../lib/api";
import { plural } from "../../lib/format";
import { pickFolder } from "../../lib/pickFolder";
import {
  useAddScriptFolder,
  useDeleteCommand,
  useIgnoredScripts,
  useIgnoreScript,
  useRefreshScripts,
  useRemoveScriptFolder,
  useScriptFolders,
  useScripts,
} from "../../lib/scripts";
import { markQueued } from "../../lib/indexer";
import { useLinkedFolders } from "../../lib/files";
import { toast } from "../../lib/toast";
import { ScriptsView } from "../../components/scripts/ScriptsView";
import { CommandDialog } from "../../components/scripts/CommandDialog";
import { Modal } from "../../components/Modal";
import {
  FolderPlusIcon,
  PlusIcon,
  RefreshIcon,
  XIcon,
} from "../../components/icons";

import { t, tx } from "../../i18n";
/** A workspace's Scripts tab: its scripts and saved commands, with its Env. */
export function WorkspaceScripts({ ws }: { ws: Workspace }) {
  const scripts = useScripts(ws.id);
  const folders = useScriptFolders();
  const linked = useLinkedFolders(ws.id);
  const addFolder = useAddScriptFolder();
  const removeFolder = useRemoveScriptFolder();
  const refresh = useRefreshScripts();
  const ignored = useIgnoredScripts(ws.id).data ?? [];
  const { restore } = useIgnoreScript();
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
    addFolder.mutate(
      { path, workspaceId: ws.id },
      {
        onSuccess: (f) => {
          markQueued(f.root_id);
          toast(
            t(
              "{display_path} is a script folder: Organize leaves its files where they are",
              { display_path: f.display_path },
            ),
          );
        },
        onError: (e) => toast(e.message, { error: true }),
      },
    );
  }

  // Only the script folders inside this workspace's own folders.
  const list = scripts.data ?? [];
  const mine = new Set((linked.data ?? []).map((l) => l.root_id));
  const folderList = (folders.data ?? []).filter((f) => mine.has(f.root_id));

  return (
    <>
      <div className="notes-embed-bar">
        <span className="muted">
          {scripts.data ? plural(list.length, "script") : "…"}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn"
            onClick={() =>
              refresh.mutate(undefined, {
                onSuccess: (s) =>
                  toast(
                    t("Read {headers} · {scripts}", {
                      headers: plural(s.headers_read, "header"),
                      scripts: plural(s.scripts, "script"),
                    }),
                  ),
                onError: (e) => toast(e.message, { error: true }),
              })
            }
            disabled={refresh.isPending}
            title={t("Read script headers again")}
          >
            <RefreshIcon size={14} />
            {t("Refresh")}
          </button>
          <button className="btn" onClick={() => setEditing("new")}>
            <PlusIcon size={14} />
            {t("New command")}
          </button>
          <button
            className="btn primary"
            onClick={add}
            disabled={addFolder.isPending}
            title={t(
              "Keep a folder's scripts in place: Organize won't move files in it. The folder is linked to this workspace.",
            )}
          >
            <FolderPlusIcon />
            {t("Add script folder")}
          </button>
        </div>
      </div>
      {folderList.length > 0 && (
        <div className="script-folders" aria-label={t("Script folders")}>
          {folderList.map((f) => (
            <span key={f.id} className="script-folder mono" title={f.path}>
              {f.display_path}
              <span className="count">{f.script_count}</span>
              <button
                aria-label={t(
                  "Stop keeping {display_path} as a script folder",
                  { display_path: f.display_path },
                )}
                title={t(
                  "Organize may move its files again. Its scripts stay, and nothing on disk changes.",
                )}
                onClick={() => removeFolder.mutate(f.id)}
              >
                <XIcon size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {scripts.isError ? (
        <div className="empty-state inset">{scripts.error.message}</div>
      ) : scripts.isPending ? null : list.length === 0 ? (
        <div className="empty-state inset">
          {tx(
            "No scripts in {name} yet. A script joins it with a {header} header, or by sitting in a folder linked to it, or {save}.",
            {
              name: ws.name,
              header: <code>{`# @workspace: ${ws.name}`}</code>,
              save: (
                <button
                  className="link-button"
                  onClick={() => setEditing("new")}
                >
                  {t("save a command")}
                </button>
              ),
            },
          )}
        </div>
      ) : (
        <ScriptsView
          scripts={list}
          selectedId={selected}
          onSelect={setSelected}
          onEditCommand={(s) => setEditing(s)}
          onDeleteCommand={(s) => setDeleting(s)}
        />
      )}

      {ignored.length > 0 && (
        <details className="script-ignored">
          <summary>{t("Ignored scripts ({n})", { n: ignored.length })}</summary>
          <ul>
            {ignored.map((x) => (
              <li key={`${x.root_id}/${x.rel_path}`}>
                <span>{x.name}</span>
                <span className="mono muted" title={x.rel_path}>
                  {x.location}
                </span>
                <button
                  className="btn"
                  disabled={restore.isPending}
                  onClick={() =>
                    restore.mutate(x, {
                      onError: (e) => toast(e.message, { error: true }),
                    })
                  }
                >
                  {t("Bring back")}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && (
        <CommandDialog
          command={editing === "new" ? undefined : editing}
          defaultWorkspace={ws.id}
          onClose={() => setEditing(null)}
          onSaved={(s) => setSelected(s.id)}
        />
      )}
      {deleting && (
        <Modal
          title={t("Delete {name}?", { name: deleting.name })}
          onClose={() => setDeleting(null)}
        >
          <p className="muted" style={{ margin: 0 }}>
            {t("The saved command is removed. Nothing else changes.")}
          </p>
          {del.error && <p className="form-error">{del.error.message}</p>}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              {t("Cancel")}
            </button>
            <button
              className="btn danger"
              disabled={del.isPending}
              onClick={() =>
                del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })
              }
            >
              {t("Delete")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
