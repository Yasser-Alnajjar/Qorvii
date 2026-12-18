import type { Workspace } from "../../lib/api";
import { useRoots } from "../../lib/queries";
import { OrganizePanel } from "../../components/organize/OrganizePanel";

const noop = () => undefined;

/** The Organize tab: the plan for this workspace's files, in the page instead of a modal. */
export function WorkspaceOrganize({ ws }: { ws: Workspace }) {
  const roots = useRoots();
  const hasManaged = !!roots.data?.some((r) => r.mode === "managed" && r.online);

  if (roots.data && !hasManaged) {
    return (
      <div className="empty-state">
        Organize moves files, so it needs a folder in Managed mode that you can reach. Switch a folder to Managed
        under its Index and mode tab.
      </div>
    );
  }
  return (
    <div className="organize-tab">
      <OrganizePanel scope={{ workspace_id: ws.id }} title={ws.name} variant="tab" onClose={noop} />
    </div>
  );
}
