import { useCallback, useState, type ReactNode } from "react";
import type { Category, FileFilter, FileRow, FileSort } from "../../lib/api";
import { CATEGORY_LABELS, useFacets } from "../../lib/files";
import { FolderIcon, XIcon } from "../icons";
import { FileTable } from "./FileTable";
import { GroupedTable } from "./GroupedTable";

const GROUP_KEY = "qorvii.files.groupByFolder";

function loadGrouped() {
  try {
    return localStorage.getItem(GROUP_KEY) === "1";
  } catch {
    return false;
  }
}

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
  openMenu,
  empty,
  groupable = false,
}: {
  /** The base filter: workspace_id, root_id or pinned. */
  scope: FileFilter;
  showWorkspace: boolean;
  openMenu: (f: FileRow, x: number, y: number) => void;
  empty: ReactNode;
  /** Offers the "Group by folder" switch. */
  groupable?: boolean;
}) {
  const [grouped, setGrouped] = useState(loadGrouped);
  const [category, setCategory] = useState<Category | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<FileSort>({ key: "modified", desc: true });

  const base: FileFilter = { ...scope, ...(tag ? { tag } : {}) };
  const filter: FileFilter = { ...base, ...(category ? { category } : {}) };
  const facets = useFacets(base);

  const onTag = useCallback((t: string) => setTag(t), []);

  // A category that empties out (after reassigning files) falls back to All.
  const counts = facets.data?.categories ?? [];
  const active = category && counts.some((c) => c.category === category) ? category : null;
  if (category && facets.data && !facets.isPlaceholderData && active === null) {
    setCategory(null);
  }

  const byFolder = groupable && grouped;

  function toggleGrouped() {
    const next = !grouped;
    setGrouped(next);
    try {
      localStorage.setItem(GROUP_KEY, next ? "1" : "0");
    } catch {
      /* the choice just won't be remembered */
    }
  }

  const tableProps = {
    sort,
    onSort: setSort,
    showWorkspace,
    onTag,
    openMenu,
  };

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
        {groupable && (
          <button
            className={grouped ? "chip active" : "chip"}
            aria-pressed={grouped}
            onClick={toggleGrouped}
            title="Show each folder's files in its own collapsible section"
          >
            <FolderIcon size={13} /> Group by folder
          </button>
        )}
      </div>

      {byFolder ? (
        <GroupedTable
          {...tableProps}
          filter={filter}
          empty={tag || active ? "No files match these filters." : empty}
        />
      ) : (
        <FileTable
          {...tableProps}
          filter={filter}
          empty={tag || active ? "No files match these filters." : empty}
        />
      )}
    </div>
  );
}
