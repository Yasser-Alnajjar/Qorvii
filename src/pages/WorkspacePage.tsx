import { useState } from "react";
import { Link, NavLink, Navigate, useParams } from "react-router";
import type { Workspace } from "../lib/api";
import { useRoots, useSetArchived, useWorkspace } from "../lib/queries";
import { useLinkFolder } from "../lib/files";
import { markQueued } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { plural } from "../lib/format";
import { toast } from "../lib/toast";
import { WorkspaceFiles } from "./workspace/WorkspaceFiles";
import { WorkspaceDialog } from "../components/WorkspaceDialog";
import { ArchiveIcon, FolderPlusIcon, PencilIcon, SparkleIcon } from "../components/icons";
import { EnvEditor } from "./workspace/EnvEditor";
import { WorkspaceScripts } from "./workspace/WorkspaceScripts";
import { OrganizeDialog } from "../components/organize/OrganizeDialog";

const TABS = ["files", "scripts", "notes", "env"] as const;
type Tab = (typeof TABS)[number];

const tabClass = ({ isActive }: { isActive: boolean }) => (isActive ? "tab active" : "tab");

export function WorkspacePage() {
  const params = useParams();
  const id = Number(params.id);
  const tab = params.tab as Tab | undefined;
  const { data: ws, isPending, isError, error } = useWorkspace(id);

  if (tab !== undefined && !TABS.includes(tab)) {
    return <Navigate to={`/workspaces/${id}`} replace />;
  }
  if (isPending) return null;
  if (isError) {
    return <Message title="Couldn't load this workspace">{error.message}</Message>;
  }
  if (!ws) {
    return (
      <Message title="Workspace not found">
        It may have been removed. <Link to="/tasks">Go to Tasks</Link>
      </Message>
    );
  }

  // `key` resets drafts (like the Env editor) when switching workspaces.
  return <WorkspaceView key={ws.id} ws={ws} tab={tab ?? "files"} />;
}

function WorkspaceView({ ws, tab }: { ws: Workspace; tab: Tab }) {
  const [editing, setEditing] = useState(false);
  const setArchived = useSetArchived();
  const link = useLinkFolder();
  const roots = useRoots();
  const base = `/workspaces/${ws.id}`;
  const [organizing, setOrganizing] = useState(false);
  const hasManaged = !!roots.data?.some((r) => r.mode === "managed" && r.online);

  async function addFolder() {
    link.reset();
    const path = await pickFolder();
    if (!path) return;
    const known = new Set(roots.data?.map((r) => r.id));
    link.mutate(
      { workspaceId: ws.id, path },
      {
        onSuccess: (l) => {
          if (!known.has(l.root_id)) markQueued(l.root_id);
          toast(`${l.display_path} is linked to ${ws.name}`);
        },
        onError: (e) => toast(e.message, { error: true }),
      },
    );
  }

  return (
    <>
      <header className="page-header tabbed">
        <div className="page-header-row">
          <div className="page-header-text">
            <h1>
              <span className="ws-dot big" style={{ background: ws.color ?? "var(--muted)" }} />
              {ws.name}
            </h1>
            <p>
              {plural(ws.folder_count, "folder")} · {plural(ws.file_count, "file")} ·{" "}
              {plural(ws.script_count, "script")}
            </p>
          </div>
          <button className="btn" onClick={() => setEditing(true)}>
            <PencilIcon size={14} />
            Edit
          </button>
          {!ws.archived && (
            <button
              className="btn"
              onClick={() => setArchived.mutate({ id: ws.id, archived: true })}
              disabled={setArchived.isPending}
              title="Hide it from the sidebar. Its files, scripts and tasks stay as they are."
            >
              <ArchiveIcon size={14} />
              Archive
            </button>
          )}
          <button
            className="btn"
            onClick={addFolder}
            disabled={link.isPending}
            title="Link a folder: its files join this workspace, now and later"
          >
            <FolderPlusIcon />
            Add folder
          </button>
          <button
            className="btn primary"
            onClick={() => setOrganizing(true)}
            disabled={!hasManaged}
            title={
              hasManaged
                ? "Plan where this workspace's files go, then approve it"
                : "Organize moves files, so it needs a folder in Managed mode"
            }
          >
            <SparkleIcon />
            Organize
          </button>
        </div>

        <nav className="tabs" aria-label="Workspace sections">
          <NavLink to={base} end className={tabClass}>
            Files
          </NavLink>
          <NavLink to={`${base}/scripts`} className={tabClass}>
            Scripts{ws.script_count > 0 && <span className="tab-count">{ws.script_count}</span>}
          </NavLink>
          <NavLink to={`${base}/notes`} className={tabClass}>
            Notes
          </NavLink>
          <NavLink to={`${base}/env`} className={tabClass}>
            Env{ws.env.length > 0 && <span className="tab-count">{ws.env.length}</span>}
          </NavLink>
        </nav>
      </header>

      <div className={tab === "files" ? "page-body fill" : tab === "scripts" ? "page-body fill flush" : "page-body"}>
        {ws.archived && (
          <div className="banner" role="status">
            <ArchiveIcon size={15} />
            <span>This workspace is archived. It's hidden from the sidebar list and nothing in it was removed.</span>
            <button
              className="btn"
              onClick={() => setArchived.mutate({ id: ws.id, archived: false })}
              disabled={setArchived.isPending}
            >
              Unarchive
            </button>
          </div>
        )}
        {setArchived.error && (
          <p className="form-error" role="alert">
            {setArchived.error.message}
          </p>
        )}

        {tab === "files" && <WorkspaceFiles ws={ws} onAddFolder={addFolder} />}
        {tab === "scripts" && <WorkspaceScripts ws={ws} />}
        {tab === "notes" && <div className="empty-state">Notes arrive in a later milestone.</div>}
        {tab === "env" && <EnvEditor ws={ws} />}
      </div>

      {editing && <WorkspaceDialog workspace={ws} onClose={() => setEditing(false)} />}
      {organizing && (
        <OrganizeDialog
          scope={{ workspace_id: ws.id }}
          title={ws.name}
          onClose={() => setOrganizing(false)}
        />
      )}
    </>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="page-header">
        <h1>{title}</h1>
      </header>
      <div className="page-body">
        <div className="empty-state">{children}</div>
      </div>
    </>
  );
}
