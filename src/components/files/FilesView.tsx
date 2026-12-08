import { useCallback, useState, type ReactNode } from "react";
import type { Category, FileFilter, FileRow, FileSort } from "../../lib/api";
import {
  CATEGORY_LABELS,
  useAssignFiles,
  useDismissSuggestion,
  useFacets,
  useSuggestions,
} from "../../lib/files";
import { toast } from "../../lib/toast";
import { XIcon } from "../icons";
import { FileTable } from "./FileTable";

function sortLabel({ key, desc }: FileSort) {
  switch (key) {
    case "modified":
      return desc ? "Newest first" : "Oldest first";
    case "size":
      return desc ? "Largest first" : "Smallest first";
    case "name":
      return desc ? "Name, Z to A" : "Name, A to Z";
    case "location":
      return desc ? "Location, Z to A" : "Location, A to Z";
  }
}

/**
 * Category chips, an optional tag filter, and the files table, for one scope:
 * a workspace, a folder, or the pinned files.
 */
export function FilesView({
  scope,
  showWorkspace,
  suggestFor,
  openMenu,
  empty,
}: {
  /** The base filter: workspace_id, root_id or pinned. */
  scope: FileFilter;
  showWorkspace: boolean;
  /** Shows files suggested for this workspace above the list. */
  suggestFor?: { id: number; name: string };
  openMenu: (f: FileRow, x: number, y: number) => void;
  empty: ReactNode;
}) {
  const [category, setCategory] = useState<Category | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<FileSort>({ key: "modified", desc: true });

  const base: FileFilter = { ...scope, ...(tag ? { tag } : {}) };
  const filter: FileFilter = { ...base, ...(category ? { category } : {}) };
  const facets = useFacets(base);
  const suggestions = useSuggestions(suggestFor?.id ?? 0, category, !!suggestFor && !tag);
  const accept = useAssignFiles();
  const reject = useDismissSuggestion();

  const onTag = useCallback((t: string) => setTag(t), []);
  const fail = (e: Error) => toast(e.message, { error: true });

  // A category that empties out (after reassigning files) falls back to All.
  const counts = facets.data?.categories ?? [];
  const active = category && counts.some((c) => c.category === category) ? category : null;
  if (category && facets.data && !facets.isPlaceholderData && active === null) {
    setCategory(null);
  }

  return (
    <div className="files-view">
      <div className="chip-bar" role="toolbar" aria-label="Filter files">
        <button
          className={active === null ? "chip active" : "chip"}
          aria-pressed={active === null}
          onClick={() => setCategory(null)}
        >
          All {facets.data?.total.toLocaleString() ?? ""}
        </button>
        {counts.map((c) => (
          <button
            key={c.category}
            className={active === c.category ? "chip active" : "chip"}
            aria-pressed={active === c.category}
            onClick={() => setCategory(active === c.category ? null : c.category)}
          >
            {CATEGORY_LABELS[c.category]} {c.count.toLocaleString()}
          </button>
        ))}
        {tag && (
          <span className="chip tag-filter">
            Tag: {tag}
            <button className="tag-chip-x" aria-label="Clear the tag filter" onClick={() => setTag(null)}>
              <XIcon size={11} />
            </button>
          </span>
        )}
        <span className="chip-bar-note">{sortLabel(sort)}</span>
      </div>

      <FileTable
        filter={filter}
        sort={sort}
        onSort={setSort}
        showWorkspace={showWorkspace}
        onTag={onTag}
        openMenu={openMenu}
        empty={tag || active ? "No files match these filters." : empty}
        suggestions={
          suggestFor && suggestions.data
            ? {
                rows: suggestions.data,
                busy: accept.isPending || reject.isPending,
                onAccept: (f) =>
                  accept.mutate(
                    { ids: [f.id], workspaceId: suggestFor.id },
                    { onSuccess: () => toast(`${f.name} is now in ${suggestFor.name}`), onError: fail },
                  ),
                onReject: (f) =>
                  reject.mutate({ fileId: f.id, workspaceId: suggestFor.id }, { onError: fail }),
              }
            : undefined
        }
      />
    </div>
  );
}
