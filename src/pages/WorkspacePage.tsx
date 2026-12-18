import { useState } from "react";
import { Link, NavLink, Navigate, useNavigate, useParams } from "react-router";
import type { Workspace } from "../lib/api";
import { useDeleteWorkspace, useRoots, useSetArchived, useWorkspace } from "../lib/queries";
import { useLinkFolder } from "../lib/files";
import { markQueued } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { plural } from "../lib/format";
import { toast } from "../lib/toast";
import { WorkspaceFiles } from "./workspace/WorkspaceFiles";
import { WorkspaceDialog } from "../components/WorkspaceDialog";
import { ArchiveIcon, FolderPlusIcon, PencilIcon, SparkleIcon, TrashIcon } from "../components/icons";
import { Modal } from "../components/Modal";
import { EnvEditor } from "./workspace/EnvEditor";
import { WorkspaceScripts } from "./workspace/WorkspaceScripts";
import { WorkspaceTasks } from "./workspace/WorkspaceTasks";
import { NotesView } from "./NotesPage";
import { useNotes } from "../lib/notes";
import { useTasks } from "../lib/tasks";
import { WorkspaceOrganize } from "./workspace/WorkspaceOrganize";

const TABS = ["files", "organize", "scripts", "tasks", "notes", "env"] as const;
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
        It may have been removed. <Link to="/">Go to Home</Link>
      </Message>
    );
  }

  // `key` resets drafts (like the Env editor) when switching workspaces.
  return <WorkspaceView key={ws.id} ws={ws} tab={tab ?? "files"} />;
}

function WorkspaceView({ ws, tab }: { ws: Workspace; tab: Tab }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const setArchived = useSetArchived();
  const link = useLinkFolder();
  const roots = useRoots();
  const openTasks = (useTasks().data ?? []).filter((t) => t.workspace_id === ws.id && t.status !== "done").length;
  const navigate = useNavigate();
  const noteCount = (useNotes().data ?? []).filter((n) => n.workspace_id === ws.id).length;
  const base = `/workspaces/${ws.id}`;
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
            className="btn danger"
            onClick={() => setDeleting(true)}
            title="Delete this workspace. Its files, scripts and tasks stay, without a workspace."
          >
            <TrashIcon size={14} />
            Delete
          </button>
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
            onClick={() => navigate(`${base}/organize`)}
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
          <NavLink to={`${base}/organize`} className={tabClass}>
            Organize
          </NavLink>
          <NavLink to={`${base}/scripts`} className={tabClass}>
            Scripts{ws.script_count > 0 && <span className="tab-count">{ws.script_count}</span>}
          </NavLink>
          <NavLink to={`${base}/tasks`} className={tabClass}>
            Tasks{openTasks > 0 && <span className="tab-count">{openTasks}</span>}
          </NavLink>
          <NavLink to={`${base}/notes`} className={tabClass}>
            Notes{noteCount > 0 && <span className="tab-count">{noteCount}</span>}
          </NavLink>
          <NavLink to={`${base}/env`} className={tabClass}>
            Env{ws.env.length > 0 && <span className="tab-count">{ws.env.length}</span>}
          </NavLink>
        </nav>
      </header>

      <div
        className={
          tab === "files" || tab === "tasks"
            ? "page-body fill"
            : tab === "notes" || tab === "scripts"
              ? "page-body fill flush"
              : "page-body"
        }
      >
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
        {tab === "organize" && <WorkspaceOrganize ws={ws} />}
        {tab === "scripts" && <WorkspaceScripts ws={ws} />}
        {tab === "tasks" && <WorkspaceTasks ws={ws} />}
        {tab === "notes" && <NotesView workspace={ws} />}
        {tab === "env" && <EnvEditor ws={ws} />}
      </div>

      {deleting && <DeleteDialog ws={ws} onClose={() => setDeleting(false)} />}
      {editing && <WorkspaceDialog workspace={ws} onClose={() => setEditing(false)} />}
    </>
  );
}

function DeleteDialog({ ws, onClose }: { ws: Workspace; onClose: () => void }) {
  const del = useDeleteWorkspace();
  const navigate = useNavigate();
  return (
    <Modal title={`Delete ${ws.name}?`} onClose={onClose}>
      <p className="dialog-text">
        This can't be undone. Its {plural(ws.file_count, "file")}, {plural(ws.script_count, "script")} and
        tasks stay, but they won't belong to a workspace any more, and its linked folders and rules are
        removed. Nothing on disk changes. To just hide it, archive it instead.
      </p>
      {del.error && (
        <p className="form-error" role="alert">
          {del.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} data-autofocus>
          Cancel
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={del.isPending}
          onClick={() =>
            del.mutate(ws.id, {
              onSuccess: () => {
                toast(`${ws.name} deleted`);
                navigate("/", { replace: true });
              },
            })
          }
        >
          Delete
        </button>
      </div>
    </Modal>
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
