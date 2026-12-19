import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { FileFilter, FileRow, FileSort, SortKey, Workspace } from "../../lib/api";
import { FILE_STATE_LABELS, extBadge, fileState, useFileRows, useFileTotal } from "../../lib/files";
import { formatBytes, formatModified, missingFor } from "../../lib/format";
import { useWorkspaces } from "../../lib/queries";
import { ArrowIcon, MoreIcon, PinIcon } from "../icons";
import { REVEAL_LABEL, revealFile } from "../../lib/fileActions";
import { Checkbox } from "../ui/checkbox";

import { t } from "../../i18n";
const ROW_HEIGHT = 46;

type OpenMenu = (file: FileRow, x: number, y: number) => void;

/** How a click on a row asks to change the selection. `range` is the rows from the last click to this one. */
export type SelectEvent = { meta: boolean; shift: boolean; range?: FileRow[] };
export type OnSelect = (file: FileRow, ev: SelectEvent) => void;

/** The header checkbox: how much of the list is selected, and what clicking it does. */
export type SelectAll = { state: boolean | "indeterminate"; onToggle: () => void; disabled?: boolean };

type Props = {
  filter: FileFilter;
  sort: FileSort;
  onSort: (s: FileSort) => void;
  /** A Workspace column, for views that span workspaces. */
  showWorkspace: boolean;
  onTag: (tag: string) => void;
  openMenu: OpenMenu;
  /** A click on a row (not on one of its own buttons). */
  onSelect?: OnSelect;
  selectedIds?: ReadonlySet<number>;
  selectAll?: SelectAll;
  empty: ReactNode;
};

const COLUMNS: { key: SortKey | null; label: string; className?: string }[] = [
  { key: "name", label: t("Name") },
  { key: "location", label: t("Location"), className: "col-loc" },
  { key: null, label: t("Tags"), className: "col-tags" },
];

/**
 * The files table. Only the rows on screen exist in the DOM, and only the
 * pages they fall in are fetched, so it stays smooth with 50,000 files.
 */
export function FileTable(props: Props) {
  const { filter, sort, onSort, showWorkspace } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  // Where the last plain or Ctrl/⌘ click was, the start of a Shift range.
  const anchor = useRef<number | null>(null);
  const { total, loading, error } = useFileTotal(filter, sort);
  const workspaces = useWorkspaces().data;

  // The compiler can't memoize this; the rows it feeds re-render on scroll anyway.
  // eslint-disable-next-line react-hooks/incompatible-library
  const v = useVirtualizer({
    count: total ?? 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    scrollMargin: margin,
  });
  const items = v.getVirtualItems();
  const start = items[0]?.index ?? 0;
  const end = (items[items.length - 1]?.index ?? 0) + 1;
  const rows = useFileRows(filter, sort, start, end);

  function select(file: FileRow, ev: SelectEvent & { index: number }) {
    let range: FileRow[] | undefined;
    if (ev.shift && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, ev.index), Math.max(anchor.current, ev.index)];
      range = [];
      // Only rows already loaded can join; a range over a gap picks up what is there.
      for (let i = a; i <= b; i++) {
        const r = rows.row(i);
        if (r) range.push(r);
      }
    } else {
      anchor.current = ev.index;
    }
    props.onSelect?.(file, { meta: ev.meta, shift: ev.shift, range });
  }

  // The header sits above the list inside the same scroller.
  useLayoutEffect(() => {
    if (listRef.current) setMargin(listRef.current.offsetTop);
  }, [total]);

  // A new filter or sort starts at the top.
  const resetKey = JSON.stringify([filter, sort]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [resetKey]);

  const wsById = new Map(workspaces?.map((w) => [w.id, w]));
  const cls = showWorkspace ? "ftable with-ws" : "ftable";
  const nothing = total === 0 && !loading;

  return (
    <div className={cls} role="table" aria-rowcount={total} aria-busy={loading}>
      <div ref={scrollRef} className="ftable-scroll">
        <TableHead sort={sort} onSort={onSort} showWorkspace={showWorkspace} selectAll={props.selectAll} />

        {(error ?? rows.error) && (
          <p className="form-error ftable-msg" role="alert">
            {(error ?? rows.error)!.message}
          </p>
        )}
        {nothing && <div className="ftable-msg">{props.empty}</div>}

        <div ref={listRef} key={resetKey} className="ftable-list" style={{ height: v.getTotalSize() }}>
          {items.map((it) => {
            const f = rows.row(it.index);
            const y = it.start - margin;
            return f ? (
              <Row
                key={f.id}
                file={f}
                y={y}
                ws={f.workspace_id === null ? undefined : wsById.get(f.workspace_id)}
                showWorkspace={showWorkspace}
                onTag={props.onTag}
                openMenu={props.openMenu}
                onSelect={props.onSelect ? select : undefined}
                selected={props.selectedIds?.has(f.id) ?? false}
                index={it.index}
              />
            ) : (
              <div
                key={`s${it.index}`}
                className="frow skeleton"
                style={{ transform: `translateY(${y}px)` }}
                aria-hidden="true"
              >
                <span />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The sortable column headers. */
export function TableHead({
  sort,
  onSort,
  showWorkspace,
  selectAll,
}: {
  sort: FileSort;
  onSort: (s: FileSort) => void;
  showWorkspace: boolean;
  selectAll?: SelectAll;
}) {
  function header(key: SortKey | null, label: string, className?: string) {
    if (!key) {
      return (
        <span key={label} className={className} role="columnheader">
          {label}
        </span>
      );
    }
    const active = sort.key === key;
    return (
      <span
        key={label}
        className={className}
        role="columnheader"
        aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}
      >
        <button
          className={active ? "th-sort active" : "th-sort"}
          onClick={() =>
            onSort(active ? { key, desc: !sort.desc } : { key, desc: key === "modified" || key === "size" })
          }
        >
          {label}
          {active && <ArrowIcon size={12} className={sort.desc ? "" : "flip"} />}
        </button>
      </span>
    );
  }
  return (
    <div className="ftable-head" role="row">
      <span className="fcell-check" role="columnheader">
        {selectAll && (
          <Checkbox
            checked={selectAll.state}
            disabled={selectAll.disabled}
            onCheckedChange={selectAll.onToggle}
            aria-label={t("Select all")}
          />
        )}
      </span>
      {COLUMNS.map((c) => header(c.key, c.label, c.className))}
      {showWorkspace && header(null, t("Workspace"))}
      {header(null, t("State"))}
      {header("modified", t("Modified"))}
      {header("size", t("Size"), "num")}
      <span aria-hidden="true" />
    </div>
  );
}

export const Row = memo(function Row({
  file: f,
  y,
  ws,
  showWorkspace,
  onTag,
  openMenu,
  onSelect,
  selected = false,
  index,
  indent = 0,
}: {
  indent?: number;
  onSelect?: (file: FileRow, ev: SelectEvent & { index: number }) => void;
  selected?: boolean;
  file: FileRow;
  y: number;
  ws: Workspace | undefined;
  showWorkspace: boolean;
  onTag: (t: string) => void;
  openMenu: OpenMenu;
  index: number;
}) {
  const missing = !!f.missing_since;
  return (
    <div
      className={["frow", missing && "missing", selected && "selected"].filter(Boolean).join(" ")}
      style={{ transform: `translateY(${y}px)` }}
      role="row"
      aria-rowindex={index + 1}
      aria-selected={onSelect ? selected : undefined}
      onMouseDown={(e) => {
        // Shift-clicking a range shouldn't also select the text between.
        if (e.shiftKey && onSelect) e.preventDefault();
      }}
      onClick={(e) => {
        // The name, tags and ⋯ are buttons with their own jobs.
        if (onSelect && !(e.target as HTMLElement).closest("button")) {
          onSelect(f, { meta: e.metaKey || e.ctrlKey, shift: e.shiftKey, index });
        }
      }}
      onDoubleClick={() => !missing && f.online && revealFile(f)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(f, e.clientX, e.clientY);
      }}
    >
      <span className="fcell-check" role="cell">
        {onSelect && (
          <Checkbox
            checked={selected}
            aria-label={t("Select {name}", { name: f.name })}
            // Ticking adds or removes this one; Shift picks the range from the last click.
            onClick={(e) => onSelect(f, { meta: true, shift: e.shiftKey, index })}
          />
        )}
      </span>
      <NameCell file={f} indent={indent} />
      <span className="fcell-loc mono" role="cell" title={f.path}>
        {missing ? missingFor(f.missing_since!) : f.location}
      </span>
      <span className="fcell-tags" role="cell">
        {f.tags.map((tag) => (
          <button key={tag} className="tag-chip" onClick={() => onTag(tag)} title={t("Only files tagged {tag}", { tag })}>
            {tag}
          </button>
        ))}
      </span>
      {showWorkspace && (
        <span className="fcell-ws" role="cell">
          {ws ? (
            <>
              <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
              <span className="ellipsis">{ws.name}</span>
            </>
          ) : (
            <span className="muted">—</span>
          )}
        </span>
      )}
      <span className={`fcell-state state-${fileState(f)}`} role="cell">
        {FILE_STATE_LABELS[fileState(f)]}
      </span>
      <span className="muted nowrap" role="cell">
        {formatModified(f.mtime)}
      </span>
      <span className="muted nowrap num" role="cell">
        {formatBytes(f.size)}
      </span>
      <MenuButton file={f} openMenu={openMenu} />
    </div>
  );
});

function NameCell({ file: f, indent }: { file: FileRow; indent: number }) {
  return (
    <span className="fcell-name" role="cell" style={indent ? { paddingInlineStart: indent * 20 } : undefined}>
      <span className="ext-badge mono">{extBadge(f)}</span>
      <button
        className="fname ellipsis"
        title={`${REVEAL_LABEL}: ${f.path}`}
        disabled={!!f.missing_since || !f.online}
        onClick={() => revealFile(f)}
      >
        {f.name}
      </button>
      {f.pinned && <PinIcon size={12} className="pinned-mark" aria-label={t("Pinned")} />}
    </span>
  );
}

function MenuButton({ file, openMenu }: { file: FileRow; openMenu: OpenMenu }) {
  return (
    <span role="cell" className="fcell-menu">
      <button
        className="icon-button row-menu"
        aria-label={t("Actions for {name}", { name: file.name })}
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          openMenu(file, r.right - 180, r.bottom + 4);
        }}
      >
        <MoreIcon size={15} />
      </button>
    </span>
  );
}
