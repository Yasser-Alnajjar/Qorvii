import { useEffect, useRef, useState } from "react";
import { matchPath, useLocation, useNavigate } from "react-router";
import { useWorkspaces } from "../lib/queries";
import { setCurrentWorkspace, useCurrentWorkspace } from "../lib/currentWorkspace";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger } from "@/components/ui/select";
import { WorkspaceDialog } from "./WorkspaceDialog";
import { PlusIcon } from "./icons";
import { registerTourFlow } from "../lib/tour";

import { t } from "../i18n";

const NEW = "__new__";

function Dot({ color, hollow }: { color: string | null; hollow?: boolean }) {
  return (
    <span
      className={hollow ? "ws-dot hollow" : "ws-dot"}
      style={hollow ? undefined : { background: color ?? "var(--muted)" }}
    />
  );
}

/**
 * The sidebar's workspace picker. Choosing one shows that workspace and
 * nothing else; the section being viewed (Tasks, Notes...) stays the same.
 */
export function WorkspaceSwitcher() {
  const workspaces = useWorkspaces().data ?? [];
  const current = useCurrentWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const [creating, setCreating] = useState(false);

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

  const active = workspaces.filter((w) => !w.archived);
  const archived = workspaces.filter((w) => w.archived);

  function pick(value: string) {
    if (value === NEW) {
      setCreating(true);
      return;
    }
    const id = Number(value);
    setCurrentWorkspace(id);
    // Keep the section: Tasks stays Tasks in the other workspace.
    const here = matchPath("/workspaces/:id/:tab?", location.pathname);
    const tab = here?.params.tab;
    navigate(tab ? `/workspaces/${id}/${tab}` : `/workspaces/${id}`);
  }

  return (
    <div className="ws-switcher" data-tour="workspaces">
      <Select value={current ? String(current.id) : undefined} onValueChange={pick}>
        <SelectTrigger className="ws-switcher-trigger" aria-label={t("Workspace")} title={t("Switch workspace")}>
          {current && (
            <span className="ws-switcher-current">
              <Dot color={current.color} hollow={current.archived} />
              <span className="ellipsis">{current.name}</span>
            </span>
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {active.map((w) => (
              <SelectItem key={w.id} value={String(w.id)}>
                <span className="ws-switcher-current">
                  <Dot color={w.color} />
                  {w.name}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
          {archived.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("Archived")}</SelectLabel>
              {archived.map((w) => (
                <SelectItem key={w.id} value={String(w.id)}>
                  <span className="ws-switcher-current">
                    <Dot color={null} hollow />
                    {w.name}
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          <SelectItem value={NEW}>
            <span className="ws-switcher-current">
              <PlusIcon size={13} />
              {t("New workspace")}
            </span>
          </SelectItem>
        </SelectContent>
      </Select>

      {creating && (
        <WorkspaceDialog
          onClose={() => {
            setCreating(false);
            settle.current?.(saved.current);
            settle.current = null;
          }}
          onSaved={(ws) => {
            saved.current = true;
            setCurrentWorkspace(ws.id);
            navigate(`/workspaces/${ws.id}`);
          }}
        />
      )}
    </div>
  );
}
