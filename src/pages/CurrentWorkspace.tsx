import { Navigate, useLocation } from "react-router";
import { useCurrentWorkspace } from "../lib/currentWorkspace";

/** Opens a section of the workspace being shown; the app has no page outside one. */
export function CurrentWorkspace({ tab }: { tab?: string }) {
  const ws = useCurrentWorkspace();
  const location = useLocation();
  // No workspace yet: the shell is showing the welcome that makes the first one.
  if (!ws) return null;
  return <Navigate to={tab ? `/workspaces/${ws.id}/${tab}` : `/workspaces/${ws.id}`} replace state={location.state} />;
}
