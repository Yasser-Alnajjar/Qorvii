import { useCallback, useDeferredValue, useEffect, useState, type ReactNode } from "react";
import type { Category, FileFilter, FileRow, FileSort } from "../../lib/api";
import { CATEGORY_LABELS, useFacets, useFileTotal, useForgetMatching } from "../../lib/files";
import { api } from "../../lib/api";
import { plural } from "../../lib/format";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";
import { FolderIcon, SearchIcon, XIcon } from "../icons";
import { FileInspector } from "./FileInspector";
import { FileTable, type OnSelect, type SelectAll } from "./FileTable";
import { BulkInspector } from "./BulkInspector";
import { GroupedTable } from "./GroupedTable";

import { t } from "../../i18n";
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
      return desc ? t("Newest first") : t("Oldest first");
    case "size":
      return desc ? t("Largest first") : t("Smallest first");
    case "name":
      return desc ? t("Name, Z to A") : t("Name, A to Z");
    case "location":
      return desc ? t("Location, Z to A") : t("Location, A to Z");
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
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const [sort, setSort] = useState<FileSort>({ key: "modified", desc: true });
  // The selection belongs to the list it was made in: another filter starts clean.
  const [sel, setSel] = useState<{ key: string; files: FileRow[] }>({ key: "", files: [] });

  const base: FileFilter = { ...scope, ...(tag ? { tag } : {}), ...(query ? { query } : {}) };
  const filter: FileFilter = { ...base, ...(category ? { category } : {}) };
  const listKey = JSON.stringify(filter);
  const selection = sel.key === listKey ? sel.files : [];
  const selectedIds = new Set(selection.map((f) => f.id));
  const clearSelection = () => setSel({ key: listKey, files: [] });

  // Esc closes the details, unless a menu or dialog is open and wants the key.
  const open = selection.length > 0;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open], .menu")) {
        setSel({ key: listKey, files: [] });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, listKey]);

  /** Click picks one; Ctrl/⌘-click adds or removes; Shift-click picks the range from the last click. */
  const onSelect: OnSelect = (file, ev) =>
    setSel((prev) => {
      const cur = prev.key === listKey ? prev.files : [];
      const has = cur.some((f) => f.id === file.id);
      let files: FileRow[];
      if (ev.shift && ev.range) files = ev.range;
      else if (ev.meta || ev.shift) files = has ? cur.filter((f) => f.id !== file.id) : [...cur, file];
      else files = cur.length === 1 && has ? cur : [file];
      return { key: listKey, files };
    });

  // The header checkbox picks every file in the list, not just the rows on screen.
  const { total } = useFileTotal(filter, sort);
  const [selectingAll, setSelectingAll] = useState(false);
  const allSelected = !!total && selection.length >= total;
  async function toggleAll() {
    if (allSelected) return clearSelection();
    const key = listKey;
    setSelectingAll(true);
    try {
      const files: FileRow[] = [];
      // The backend hands out at most 1,000 rows a request.
      for (let offset = 0; total === undefined || offset < total; offset += 1000) {
        const page = await api.filesQuery(filter, sort, offset, 1000);
        files.push(...page.rows);
        if (page.rows.length < 1000 || files.length >= page.total) break;
      }
      // Tied to the list it was made in: if the filter changed meanwhile, it just won't show.
      setSel({ key, files });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { error: true });
    } finally {
      setSelectingAll(false);
    }
  }
  const selectAll: SelectAll = {
    state: allSelected ? true : selection.length > 0 ? "indeterminate" : false,
    onToggle: () => void toggleAll(),
    disabled: selectingAll || !total,
  };

  const facets = useFacets(base);
  const forget = useForgetMatching();
  const [confirming, setConfirming] = useState(false);
  const missing = facets.data?.missing ?? 0;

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
    onSelect,
    selectedIds,
    selectAll,
  };

  return (
    <div className="files-split">
    <div className="files-view">
      <div className="files-search">
        <SearchIcon size={14} />
        <input
          type="search"
          className="input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("Search files by name or path…")}
          aria-label={t("Search files by name or path…")}
          spellCheck={false}
        />
      </div>
      <div className="chip-bar" role="toolbar" aria-label={t("Filter files")}>
        <button
          className={active === null ? "chip active" : "chip"}
          aria-pressed={active === null}
          onClick={() => setCategory(null)}
        >
          {t("All")}{" "}{facets.data?.total.toLocaleString() ?? ""}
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
            {t("Tag:")}{" "}{tag}
            <button className="tag-chip-x" aria-label={t("Clear the tag filter")} onClick={() => setTag(null)}>
              <XIcon size={11} />
            </button>
          </span>
        )}
        <span className="chip-bar-note">{sortLabel(sort)}</span>
        {missing > 0 && (
          <button
            className="chip chip-danger"
            onClick={() => setConfirming(true)}
            title={t("Drop every file listed here that can't be found, instead of waiting for it to age out")}
          >
            {t("Forget all missing ({toLocaleString})", { toLocaleString: missing.toLocaleString() })}</button>
        )}
        {groupable && (
          <button
            className={grouped ? "chip active" : "chip"}
            aria-pressed={grouped}
            onClick={toggleGrouped}
            title={t("Show each folder's files in its own collapsible section")}
          >
            <FolderIcon size={13} /> {" "}{t("Group by folder")}</button>
        )}
      </div>

      {confirming && (
        <Modal title={t("Forget {files}?", { files: plural(missing, "missing file") })} onClose={() => setConfirming(false)}>
          <p className="dialog-text">
            {tag
              ? t("Qorvii drops the files it can’t find with the tag “{tag}” from this list now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.", { tag })
              : t("Qorvii drops the files it can’t find from this list now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.")}
          </p>
          {forget.error && (
            <p className="form-error" role="alert">
              {forget.error.message}
            </p>
          )}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setConfirming(false)} data-autofocus>
              {t("Cancel")}</button>
            <button
              className="btn danger"
              disabled={forget.isPending}
              onClick={() =>
                forget.mutate(base, {
                  onSuccess: (n) => {
                    toast(t("Forgot {files}", { files: plural(n, "file") }));
                    setConfirming(false);
                  },
                })
              }
            >
              {t("Forget")}</button>
          </div>
        </Modal>
      )}

      {byFolder ? (
        <GroupedTable
          {...tableProps}
          filter={filter}
          empty={tag || active || query ? t("No files match these filters.") : empty}
        />
      ) : (
        <FileTable
          {...tableProps}
          filter={filter}
          empty={tag || active || query ? t("No files match these filters.") : empty}
        />
      )}
    </div>
    {selection.length === 1 && <FileInspector file={selection[0]} onClose={clearSelection} />}
    {selection.length > 1 && <BulkInspector files={selection} onClose={clearSelection} />}
    </div>
  );
}
