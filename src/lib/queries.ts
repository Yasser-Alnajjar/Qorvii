import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type NewWorkspace, type Workspace, type WorkspacePatch } from "./api";

export const queryKeys = {
  appInfo: ["app_info"] as const,
  workspaces: ["workspaces"] as const,
};

export function useAppInfo() {
  return useQuery({ queryKey: queryKeys.appInfo, queryFn: api.appInfo, staleTime: Infinity });
}

/** Every workspace, active and archived, sorted by name. */
export function useWorkspaces() {
  return useQuery({ queryKey: queryKeys.workspaces, queryFn: api.workspaceList });
}

export function useWorkspace(id: number) {
  const q = useWorkspaces();
  return { ...q, data: q.data?.find((w) => w.id === id) };
}

/** Puts the returned workspace into the cached list, then refetches it. */
function useWorkspaceMutation<A>(fn: (args: A) => Promise<Workspace>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (ws) => {
      qc.setQueryData<Workspace[]>(queryKeys.workspaces, (list) => {
        if (!list) return [ws];
        const next = list.some((w) => w.id === ws.id)
          ? list.map((w) => (w.id === ws.id ? ws : w))
          : [...list, ws];
        return next.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      });
      return qc.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
}

export const useCreateWorkspace = () =>
  useWorkspaceMutation((input: NewWorkspace) => api.workspaceCreate(input));

export const useUpdateWorkspace = () =>
  useWorkspaceMutation(({ id, patch }: { id: number; patch: WorkspacePatch }) =>
    api.workspaceUpdate(id, patch),
  );

export const useSetArchived = () =>
  useWorkspaceMutation(({ id, archived }: { id: number; archived: boolean }) =>
    archived ? api.workspaceArchive(id) : api.workspaceUnarchive(id),
  );
