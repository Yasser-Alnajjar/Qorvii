import { useEffect, useRef, useState } from "react";
import { NavLink, useMatch, useNavigate } from "react-router";
import type { Workspace } from "../lib/api";
import { useWorkspaces } from "../lib/queries";
import { useFacets } from "../lib/files";
import { ChevronRightIcon, FolderIcon, PlusIcon } from "./icons";
import { WorkspaceDialog } from "./WorkspaceDialog";
import { registerTourFlow } from "../lib/tour";

import { t } from "../i18n";
const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? "nav-item active" : "nav-item";

/** The Workspaces group in the sidebar: active ones, then a collapsed Archived group. */
export function WorkspaceNav() {
  const { data, isError, error } = useWorkspaces();
  const [creating, setCreating] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const navigate = useNavigate();
  const match = useMatch("/workspaces/:id/*");
  const all = useFacets({});

  // The tour's "Create a workspace now": open the dialog, wait for it to close.
  const settle = useRef<((saved: boolean) => void) | null>(null);
  const saved = useRef(false);
  useEffect(
    () =>
      registerTourFlow(
        "new-workspace",
        () =>
          new Promise((resolve) => {
            saved.current = false;
            settle.current = resolve;
            setCreating(true);
          }),
      ),
    [],
  );

  const active = data?.filter((w) => !w.archived) ?? [];
  const archived = data?.filter((w) => w.archived) ?? [];
  // Viewing an archived workspace keeps its group open so the selection is visible.
  const viewingArchived = archived.some((w) => String(w.id) === match?.params.id);
  const showArchived = archivedOpen || viewingArchived;

  return (
    <section className="nav-group" aria-labelledby="nav-workspaces" data-tour="workspaces">
      <div className="nav-group-title" id="nav-workspaces">
        {t("Workspaces")}<button
          className="icon-button"
          aria-label={t("New workspace")}
          title={t("New workspace")}
          onClick={() => setCreating(true)}
        >
          <PlusIcon />
        </button>
      </div>

      {isError ? (
        <p className="nav-empty err" title={error.message}>
          {t("Couldn't load workspaces")}</p>
      ) : data && active.length === 0 && archived.length === 0 ? (
        <button className="nav-empty nav-empty-action" onClick={() => setCreating(true)}>
          {t("No workspaces yet · Create one")}</button>
      ) : (
        <>
          <NavLink to="/files" className={navClass} title={t("Every file, in any workspace or none")}>
            <FolderIcon size={15} />
            <span className="nav-label">{t("All Workspaces")}</span>
            {!!all.data?.total && <span className="count">{all.data.total.toLocaleString()}</span>}
          </NavLink>
          {active.map((w) => (
            <WorkspaceLink key={w.id} ws={w} />
          ))}
        </>
      )}

      {archived.length > 0 && (
        <>
          <button
            className="nav-item muted archived-toggle"
            aria-expanded={showArchived}
            aria-controls="nav-archived"
            onClick={() => setArchivedOpen(!showArchived)}
            disabled={viewingArchived}
          >
            <ChevronRightIcon size={14} className="chevron" />
            {t("Archived")}<span className="count">{archived.length}</span>
          </button>
          {showArchived && (
            <div id="nav-archived" className="nav-subgroup">
              {archived.map((w) => (
                <WorkspaceLink key={w.id} ws={w} />
              ))}
            </div>
          )}
        </>
      )}

      {creating && (
        <WorkspaceDialog
          onClose={() => {
            setCreating(false);
            settle.current?.(saved.current);
            settle.current = null;
          }}
          onSaved={(ws) => {
            saved.current = true;
            navigate(`/workspaces/${ws.id}`);
          }}
        />
      )}
    </section>
  );
}

function WorkspaceLink({ ws }: { ws: Workspace }) {
  return (
    <NavLink to={`/workspaces/${ws.id}`} className={navClass} title={ws.name}>
      <span
        className={ws.archived ? "ws-dot hollow" : "ws-dot"}
        style={ws.archived ? undefined : { background: ws.color ?? "var(--muted)" }}
      />
      <span className="nav-label">{ws.name}</span>
      {!ws.archived && ws.file_count > 0 && <span className="count">{ws.file_count}</span>}
    </NavLink>
  );
}
