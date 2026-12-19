// Queries and mutations for files. Every key starts with `queryKeys.files`, so
// one invalidation after a change (or an index event) refreshes them all;
// react-query refetches only what is on screen.

import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, type Category, type FileFilter, type FilePage, type FileRow, type FileSort } from "./api";
import { queryKeys } from "./queries";

import { t } from "../i18n";
export const CATEGORY_LABELS: Record<Category, string> = {
  contracts: t("Contracts"),
  finance: t("Finance"),
  documents: t("Documents"),
  images: t("Images"),
  code: t("Code"),
  archives: t("Archives"),
  media: t("Media"),
  other: t("Other"),
};

/** Rows per request. The table asks only for the pages it shows. */
export const PAGE_SIZE = 200;

const k = {
  page: (f: FileFilter, s: FileSort, p: number) => [...queryKeys.files, "page", f, s, p] as const,
  facets: (f: FileFilter) => [...queryKeys.files, "facets", f] as const,
  dirs: (f: FileFilter) => [...queryKeys.files, "dirs", f] as const,
  pins: [...queryKeys.files, "pins"] as const,
  tags: [...queryKeys.files, "tags"] as const,
  linked: (ws: number) => [...queryKeys.files, "linked", ws] as const,
};

function useFirstPage(filter: FileFilter, sort: FileSort) {
  return useQuery({
    queryKey: k.page(filter, sort, 0),
    queryFn: () => api.filesQuery(filter, sort, 0, PAGE_SIZE),
    placeholderData: keepPreviousData,
  });
}

/**
 * How many files match. Keeps the previous filter's count while a new one
 * loads, so the list doesn't collapse.
 */
export function useFileTotal(filter: FileFilter, sort: FileSort) {
  const q = useFirstPage(filter, sort);
  return { total: q.data?.total, loading: q.isPending || q.isPlaceholderData, error: q.error };
}

/**
 * Rows `start..end` of the list, fetched a page at a time. `row(i)` is
 * undefined until its page arrives.
 */
export function useFileRows(filter: FileFilter, sort: FileSort, start: number, end: number) {
  const first = useFirstPage(filter, sort);
  const from = Math.max(1, Math.floor(start / PAGE_SIZE));
  const to = Math.floor(Math.max(start, end - 1) / PAGE_SIZE);
  const pages: number[] = [];
  for (let p = from; p <= to; p++) pages.push(p);
  const rest = useQueries({
    queries: pages.map((p) => ({
      queryKey: k.page(filter, sort, p),
      queryFn: () => api.filesQuery(filter, sort, p * PAGE_SIZE, PAGE_SIZE),
    })),
  });

  const byPage = new Map<number, FileRow[]>();
  if (first.data && !first.isPlaceholderData) byPage.set(0, first.data.rows);
  pages.forEach((p, i) => {
    const d = rest[i].data;
    if (d) byPage.set(p, d.rows);
  });
  return {
    error: rest.find((r) => r.error)?.error ?? null,
    row: (i: number): FileRow | undefined => byPage.get(Math.floor(i / PAGE_SIZE))?.[i % PAGE_SIZE],
  };
}

export function useFacets(filter: FileFilter) {
  return useQuery({
    queryKey: k.facets(filter),
    queryFn: () => api.filesFacets(filter),
    placeholderData: keepPreviousData,
  });
}

export function useDirs(filter: FileFilter) {
  return useQuery({
    queryKey: k.dirs(filter),
    queryFn: () => api.filesDirs(filter),
    placeholderData: keepPreviousData,
  });
}

export function usePins() {
  return useQuery({ queryKey: k.pins, queryFn: api.pinList });
}

export function useTags() {
  return useQuery({ queryKey: k.tags, queryFn: api.tagList });
}

export function useLinkedFolders(workspaceId: number) {
  return useQuery({ queryKey: k.linked(workspaceId), queryFn: () => api.workspaceFolders(workspaceId) });
}

/** A file change can move counts anywhere: refresh files, workspaces and folders. */
function useFilesMutation<A, R>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.files }),
        qc.invalidateQueries({ queryKey: queryKeys.workspaces }),
        qc.invalidateQueries({ queryKey: queryKeys.roots }),
      ]),
  });
}

export const useAssignFiles = () =>
  useFilesMutation(({ ids, workspaceId }: { ids: number[]; workspaceId: number | null }) =>
    api.fileAssignWorkspace(ids, workspaceId),
  );

export const useAssignFolder = () =>
  useFilesMutation(
    ({ rootId, relDir, workspaceId }: { rootId: number; relDir: string; workspaceId: number | null }) =>
      api.folderAssignWorkspace(rootId, relDir, workspaceId),
  );

export const useLinkFolder = () =>
  useFilesMutation(({ workspaceId, path }: { workspaceId: number; path: string }) =>
    api.workspaceLinkFolder(workspaceId, path),
  );

export const useUnlinkFolder = () => useFilesMutation((linkId: number) => api.workspaceUnlinkFolder(linkId));

export const useTagAdd = () =>
  useFilesMutation(({ ids, name }: { ids: number[]; name: string }) => api.tagAdd(ids, name));

export const useTagRemove = () =>
  useFilesMutation(({ ids, name }: { ids: number[]; name: string }) => api.tagRemove(ids, name));

export const useForgetFiles = () => useFilesMutation((ids: number[]) => api.fileForget(ids));

export const useForgetMissing = () => useFilesMutation((rootId: number | null) => api.filesForgetMissing(rootId));

export const useForgetMatching = () => useFilesMutation((filter: FileFilter) => api.filesForgetMatching(filter));

export const useForgetFolder = () =>
  useFilesMutation(({ rootId, relDir }: { rootId: number; relDir: string }) => api.filesForgetFolder(rootId, relDir));

export const useSetPinned = () =>
  useFilesMutation(({ id, pinned }: { id: number; pinned: boolean }) =>
    pinned ? api.pinAdd(id) : api.pinRemove(id),
  );

/** Pins or unpins several files at once. */
export const useSetPinnedMany = () =>
  useFilesMutation(async ({ ids, pinned }: { ids: number[]; pinned: boolean }) => {
    await Promise.all(ids.map((id) => (pinned ? api.pinAdd(id) : api.pinRemove(id))));
  });

/** Ignores a file or folder by path; the rescan drops its rows. */
export function useIgnorePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.ignoreAddPath,
    onSuccess: (list) => qc.setQueryData(queryKeys.ignore, list),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.files }),
  });
}

/** The folder a file is in, relative to its root: "" for the root itself. */
export function dirOf(relPath: string) {
  const i = relPath.lastIndexOf("/");
  return i < 0 ? "" : relPath.slice(0, i);
}

/** The absolute path of the folder a file is in. */
export function parentPath(path: string) {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i <= 0 ? path : path.slice(0, i);
}

/** Short badge text: the extension, or a dash. */
export function extBadge(f: Pick<FileRow, "ext">) {
  return f.ext ? f.ext.slice(0, 4).toUpperCase() : "—";
}

export type FileState = "normal" | "offline" | "missing";

export const FILE_STATE_LABELS: Record<FileState, string> = {
  normal: t("Normal"),
  offline: t("Offline"),
  missing: t("Missing"),
};

/** Missing wins over Offline: a file that can't be found may just be on a disk that's away. */
export function fileState(f: Pick<FileRow, "missing_since" | "online">): FileState {
  return f.missing_since ? "missing" : f.online ? "normal" : "offline";
}

/**
 * The newest copy of a file the table has loaded, so an open panel shows a
 * pin, tag or workspace change as soon as the lists refetch. Falls back to
 * the copy it was given when no loaded page holds the file any more.
 */
export function useFreshFile(file: FileRow): FileRow {
  const qc = useQueryClient();
  const cache = qc.getQueryCache();
  const found = useSyncExternalStore(
    (notify) => cache.subscribe(notify),
    () => {
      for (const [, data] of qc.getQueriesData<FilePage>({ queryKey: [...queryKeys.files, "page"] })) {
        const hit = data?.rows.find((r) => r.id === file.id);
        if (hit) return hit;
      }
      for (const [, data] of qc.getQueriesData<FileRow[]>({ queryKey: k.pins })) {
        const hit = data?.find((r) => r.id === file.id);
        if (hit) return hit;
      }
      return undefined;
    },
  );
  return found ?? file;
}
