import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { FileFilter, FileRow, FileSort, SortKey, Workspace } from "../../lib/api";
import { extBadge, useFileRows, useFileTotal } from "../../lib/files";
import { formatBytes, formatModified, missingFor } from "../../lib/format";
import { useWorkspaces } from "../../lib/queries";
import { ArrowIcon, CheckIcon, MoreIcon, PinIcon, XIcon } from "../icons";
import { REVEAL_LABEL, revealFile } from "../../lib/fileActions";

const ROW_HEIGHT = 46;

type OpenMenu = (file: FileRow, x: number, y: number) => void;

export type Suggestions = {
  rows: FileRow[];
  onAccept: (f: FileRow) => void;
  onReject: (f: FileRow) => void;
  busy: boolean;
};

type Props = {
  filter: FileFilter;
  sort: FileSort;
  onSort: (s: FileSort) => void;
  /** A Workspace column, for views that span workspaces. */
  showWorkspace: boolean;
  onTag: (tag: string) => void;
  openMenu: OpenMenu;
  suggestions?: Suggestions;
  empty: ReactNode;
};

const COLUMNS: { key: SortKey | null; label: string; className?: string }[] = [
  { key: "name", label: "Name" },
  { key: "location", label: "Location" },
  { key: null, label: "Tags" },
];

/**
 * The files table. Only the rows on screen exist in the DOM, and only the
 * pages they fall in are fetched, so it stays smooth with 50,000 files.
 */
export function FileTable(props: Props) {
  const { filter, sort, onSort, showWorkspace, suggestions } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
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

  // The header and suggestions sit above the list inside the same scroller.
  useLayoutEffect(() => {
    if (listRef.current) setMargin(listRef.current.offsetTop);
  }, [suggestions?.rows.length, total]);

  // A new filter or sort starts at the top.
  const resetKey = JSON.stringify([filter, sort]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [resetKey]);

  const wsById = new Map(workspaces?.map((w) => [w.id, w]));
  const cls = showWorkspace ? "ftable with-ws" : "ftable";
  const hasSuggestions = !!suggestions && suggestions.rows.length > 0;
  const nothing = total === 0 && !hasSuggestions && !loading;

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
    <div className={cls} role="table" aria-rowcount={total} aria-busy={loading}>
      <div ref={scrollRef} className="ftable-scroll">
        <div className="ftable-head" role="row">
          {COLUMNS.map((c) => header(c.key, c.label, c.className))}
          {showWorkspace && header(null, "Workspace")}
          {header("modified", "Modified")}
          {header("size", "Size", "num")}
          <span aria-hidden="true" />
        </div>

        {hasSuggestions &&
          suggestions.rows.map((f) => (
            <SuggestionRow key={f.id} file={f} s={suggestions} openMenu={props.openMenu} />
          ))}

        {(error ?? rows.error) && (
          <p className="form-error ftable-msg" role="alert">
            {(error ?? rows.error)!.message}
          </p>
        )}
        {nothing && <div className="ftable-msg">{props.empty}</div>}

        <div ref={listRef} className="ftable-list" style={{ height: v.getTotalSize() }}>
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

const Row = memo(function Row({
  file: f,
  y,
  ws,
  showWorkspace,
  onTag,
  openMenu,
  index,
}: {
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
      className={missing ? "frow missing" : "frow"}
      style={{ transform: `translateY(${y}px)` }}
      role="row"
      aria-rowindex={index + 1}
      onDoubleClick={() => !missing && f.online && revealFile(f)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(f, e.clientX, e.clientY);
      }}
    >
      <NameCell file={f} />
      <span className="fcell-loc mono" role="cell" title={f.path}>
        {missing ? missingFor(f.missing_since!) : f.location}
      </span>
      <span className="fcell-tags" role="cell">
        {f.tags.map((t) => (
          <button key={t} className="tag-chip" onClick={() => onTag(t)} title={`Only files tagged ${t}`}>
            {t}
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

function NameCell({ file: f }: { file: FileRow }) {
  return (
    <span className="fcell-name" role="cell">
      <span className="ext-badge mono">{extBadge(f)}</span>
      <button
        className="fname ellipsis"
        title={`${REVEAL_LABEL}: ${f.path}`}
        disabled={!!f.missing_since || !f.online}
        onClick={() => revealFile(f)}
      >
        {f.name}
      </button>
      {f.pinned && <PinIcon size={12} className="pinned-mark" aria-label="Pinned" />}
    </span>
  );
}

function MenuButton({ file, openMenu }: { file: FileRow; openMenu: OpenMenu }) {
  return (
    <span role="cell" className="fcell-menu">
      <button
        className="icon-button row-menu"
        aria-label={`Actions for ${file.name}`}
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

function SuggestionRow({ file: f, s, openMenu }: { file: FileRow; s: Suggestions; openMenu: OpenMenu }) {
  return (
    <div
      className="frow suggested"
      role="row"
      onDoubleClick={() => revealFile(f)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(f, e.clientX, e.clientY);
      }}
    >
      <NameCell file={f} />
      <span className="fcell-loc mono" role="cell" title={f.path}>
        {f.location}
      </span>
      <span className="fcell-tags" role="cell">
        <button
          className="suggest-chip"
          onClick={() => s.onAccept(f)}
          disabled={s.busy}
          title="Put this file in the workspace"
        >
          <CheckIcon size={12} />
          Suggested · accept
        </button>
      </span>
      {/* Keeps the columns in step when the Workspace column is on. */}
      <span className="fcell-ws" role="cell" />
      <span className="muted nowrap" role="cell">
        {formatModified(f.mtime)}
      </span>
      <span className="muted nowrap num" role="cell">
        {formatBytes(f.size)}
      </span>
      <span role="cell" className="fcell-menu">
        <button
          className="icon-button"
          onClick={() => s.onReject(f)}
          disabled={s.busy}
          aria-label={`Don't suggest ${f.name} again`}
          title="Don't suggest it again"
        >
          <XIcon size={14} />
        </button>
      </span>
    </div>
  );
}
