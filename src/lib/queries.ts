import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type NewWorkspace,
  type Root,
  type RootMode,
  type Workspace,
  type WorkspacePatch,
} from "./api";

export const queryKeys = {
  appInfo: ["app_info"] as const,
  workspaces: ["workspaces"] as const,
  roots: ["roots"] as const,
  ignore: ["ignore"] as const,
  /** Everything about files: pages, facets, pins, tags, links. */
  files: ["files"] as const,
  tasks: ["tasks"] as const,
  notes: ["notes"] as const,
  scripts: ["scripts"] as const,
  organize: ["organize"] as const,
  settings: ["settings"] as const,
};

export function useAppInfo() {
  return useQuery({ queryKey: queryKeys.appInfo, queryFn: api.appInfo, staleTime: Infinity });
}

/**
 * AI tools connected right now. Each running MCP server touches a file every
 * few seconds, so this looks again on a timer; a tool that quits drops out
 * within half a minute.
 */
export function useMcpStatus() {
  return useQuery({
    queryKey: ["mcp", "status"],
    queryFn: api.mcpStatus,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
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

export const useSetWorkspaceTemplate = () =>
  useWorkspaceMutation(({ id, templateId }: { id: number; templateId: number | null }) =>
    api.workspaceSetTemplate(id, templateId),
  );

export const useSetWorkspaceIgnore = () =>
  useWorkspaceMutation(({ id, patterns }: { id: number; patterns: string[] }) =>
    api.workspaceSetIgnore(id, patterns),
  );

export const useSetArchived = () =>
  useWorkspaceMutation(({ id, archived }: { id: number; archived: boolean }) =>
    archived ? api.workspaceArchive(id) : api.workspaceUnarchive(id),
  );

/** What deleting a workspace would remove, for its confirmation. */
export function useDeleteImpact(id: number) {
  return useQuery({
    queryKey: [...queryKeys.workspaces, "impact", id],
    queryFn: () => api.workspaceDeleteImpact(id),
    gcTime: 0,
  });
}

export function useDeleteWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.workspaceDelete,
    onSettled: () =>
      Promise.all(
        [queryKeys.workspaces, queryKeys.files, queryKeys.roots, queryKeys.scripts, queryKeys.tasks, queryKeys.notes].map(
          (queryKey) => qc.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

// Folders

export function useRoots() {
  return useQuery({ queryKey: queryKeys.roots, queryFn: api.rootList });
}

export function useRoot(id: number) {
  const q = useRoots();
  return { ...q, data: q.data?.find((r) => r.id === id) };
}

function putRoot(qc: ReturnType<typeof useQueryClient>, root: Root) {
  qc.setQueryData<Root[]>(queryKeys.roots, (list) => {
    if (!list) return [root];
    return list.some((r) => r.id === root.id)
      ? list.map((r) => (r.id === root.id ? root : r))
      : [...list, root].sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: "base" }));
  });
}

export function useRemoveRoot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.rootRemove,
    onSuccess: (_, id) => {
      qc.setQueryData<Root[]>(queryKeys.roots, (list) => list?.filter((r) => r.id !== id));
      return qc.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
}

export function useSetRootMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, mode }: { id: number; mode: RootMode }) => api.rootSetMode(id, mode),
    onSuccess: (root) => putRoot(qc, root),
  });
}

export function useRescan() {
  return useMutation({ mutationFn: api.rootRescan });
}

export function useIgnoreList() {
  return useQuery({ queryKey: queryKeys.ignore, queryFn: api.ignoreGet });
}

export function useSetIgnoreList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.ignoreSet,
    onSuccess: (list) => qc.setQueryData(queryKeys.ignore, list),
  });
}
