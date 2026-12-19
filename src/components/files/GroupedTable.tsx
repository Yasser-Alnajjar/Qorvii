import { Fragment, useMemo, useState, type ReactNode } from "react";
import type { DirCount, FileFilter, FileRow, FileSort, Root, Workspace } from "../../lib/api";
import { PAGE_SIZE, useDirs, useFileRows, useFileTotal } from "../../lib/files";
import { plural } from "../../lib/format";
import { useRoots, useWorkspaces } from "../../lib/queries";
import { ChevronRightIcon, FolderIcon } from "../icons";
import { Row, TableHead, type OnSelect, type SelectAll } from "./FileTable";
import { ForgetFolderDialog } from "./ForgetFolderDialog";

import { t } from "../../i18n";
const INDENT = 20;

type Node = {
  key: string;
  rootId: number;
  /** Relative to the root; empty for the root itself. */
  dir: string;
  name: string;
  /** Files in this folder and everything under it. */
  total: number;
  /** Files directly in this folder. */
  direct: number;
  /** Missing files in this folder and everything under it. */
  missing: number;
  children: Node[];
};

const byName = (a: Node, b: Node) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** One tree per added folder, from the flat list of folders that hold files. */
function buildTree(dirs: DirCount[], roots: Root[]): Node[] {
  const out: Node[] = [];
  for (const root of roots) {
    const mine = dirs.filter((d) => d.root_id === root.id);
    if (mine.length === 0) continue;
    const top: Node = { key: `${root.id}:`, rootId: root.id, dir: "", name: root.name, total: 0, direct: 0, missing: 0, children: [] };
    const index = new Map<string, Node>([["", top]]);
    for (const d of mine) {
      const path: Node[] = [top];
      let acc = "";
      for (const seg of d.rel_dir === "" ? [] : d.rel_dir.split("/")) {
        acc = acc ? `${acc}/${seg}` : seg;
        let n = index.get(acc);
        if (!n) {
          n = { key: `${root.id}:${acc}`, rootId: root.id, dir: acc, name: seg, total: 0, direct: 0, missing: 0, children: [] };
          index.set(acc, n);
          path[path.length - 1].children.push(n);
        }
        path.push(n);
      }
      path[path.length - 1].direct += d.count;
      for (const n of path) {
        n.total += d.count;
        n.missing += d.missing;
      }
    }
    for (const n of index.values()) n.children.sort(byName);
    out.push(top);
  }
  return out;
}

type Shared = {
  filter: FileFilter;
  sort: FileSort;
  showWorkspace: boolean;
  onTag: (t: string) => void;
  openMenu: (f: FileRow, x: number, y: number) => void;
  onSelect?: OnSelect;
  selectedIds?: ReadonlySet<number>;
  wsById: Map<number, Workspace>;
  toggled: Set<string>;
  toggle: (key: string) => void;
  onForget: (node: Node) => void;
};

/**
 * The files table with folders as nested, collapsible rows: each folder holds
 * its subfolders first, then the files directly in it. The added folders
 * themselves aren't shown; their contents sit at the top. Folders start closed.
 */
export function GroupedTable({
  filter,
  sort,
  onSort,
  showWorkspace,
  onTag,
  openMenu,
  onSelect,
  selectedIds,
  selectAll,
  empty,
}: {
  filter: FileFilter;
  sort: FileSort;
  onSort: (s: FileSort) => void;
  showWorkspace: boolean;
  onTag: (t: string) => void;
  openMenu: (f: FileRow, x: number, y: number) => void;
  onSelect?: OnSelect;
  selectedIds?: ReadonlySet<number>;
  selectAll?: SelectAll;
  empty: ReactNode;
}) {
  const dirs = useDirs(filter);
  const roots = useRoots().data;
  const workspaces = useWorkspaces().data;
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [forgetting, setForgetting] = useState<Node | null>(null);

  const tree = useMemo(() => buildTree(dirs.data ?? [], roots ?? []), [dirs.data, roots]);
  const wsById = useMemo(() => new Map(workspaces?.map((w) => [w.id, w])), [workspaces]);
  const toggle = (key: string) =>
    setToggled((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const shared: Shared = { filter, sort, showWorkspace, onTag, openMenu, onSelect, selectedIds, wsById, toggled, toggle, onForget: setForgetting };
  const nothing = dirs.data && !dirs.isPlaceholderData && tree.length === 0;

  return (
    <div
      className={showWorkspace ? "ftable with-ws" : "ftable"}
      role="treegrid"
      aria-busy={dirs.isPending || dirs.isPlaceholderData}
    >
      <div className="ftable-scroll">
        <TableHead sort={sort} onSort={onSort} showWorkspace={showWorkspace} selectAll={selectAll} />
        {dirs.error && (
          <p className="form-error ftable-msg" role="alert">
            {dirs.error.message}
          </p>
        )}
        {nothing && <div className="ftable-msg">{empty}</div>}
        {/* A new filter or sort remounts the list, so it animates in afresh. */}
        <div className="ftable-flow" key={JSON.stringify([filter, sort])}>
          {tree.map((root) => (
            <Fragment key={root.key}>
              {root.children.map((c) => (
                <DirNode key={c.key} node={c} depth={0} s={shared} />
              ))}
              {root.direct > 0 && <DirFiles node={root} depth={0} s={shared} />}
            </Fragment>
          ))}
        </div>
      </div>
      {forgetting && (
        <ForgetFolderDialog
          rootId={forgetting.rootId}
          relDir={forgetting.dir}
          name={forgetting.name}
          missing={forgetting.missing}
          onClose={() => setForgetting(null)}
        />
      )}
    </div>
  );
}

function DirNode({ node, depth, s }: { node: Node; depth: number; s: Shared }) {
  const open = s.toggled.has(node.key);
  return (
    <>
      <div className="frow folder-row" role="row" aria-level={depth + 1} aria-expanded={open}>
        <button
          className="folder-toggle"
          style={{ paddingInlineStart: depth * INDENT }}
          onClick={() => s.toggle(node.key)}
          title={node.dir || node.name}
        >
          <ChevronRightIcon size={14} className={open ? "chev open" : "chev"} />
          <FolderIcon size={15} />
          <span className="folder-name ellipsis">{node.name}</span>
          <span className="folder-count">{plural(node.total, "file")}</span>
        </button>
        {node.missing > 0 && (
          <button
            className="folder-forget-btn"
            onClick={() => s.onForget(node)}
            title={t("Drop this folder's missing files from Qorvii")}
          >
            {t("Forget {toLocaleString} missing…", { toLocaleString: node.missing.toLocaleString() })}</button>
        )}
      </div>
      {open && (
        <>
          {node.children.map((c) => (
            <DirNode key={c.key} node={c} depth={depth + 1} s={s} />
          ))}
          {node.direct > 0 && <DirFiles node={node} depth={depth + 1} s={s} />}
        </>
      )}
    </>
  );
}

/** The files directly in one folder, a page at a time. */
function DirFiles({ node, depth, s }: { node: Node; depth: number; s: Shared }) {
  const filter: FileFilter = { ...s.filter, root_id: node.rootId, rel_dir: node.dir };
  const [shown, setShown] = useState(PAGE_SIZE);
  const { total } = useFileTotal(filter, s.sort);
  const rows = useFileRows(filter, s.sort, 0, shown);
  const count = Math.min(total ?? node.direct, shown);
  const left = (total ?? node.direct) - count;

  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const f = rows.row(i);
        return f ? (
          <Row
            key={f.id}
            file={f}
            y={0}
            ws={f.workspace_id === null ? undefined : s.wsById.get(f.workspace_id)}
            showWorkspace={s.showWorkspace}
            onTag={s.onTag}
            openMenu={s.openMenu}
            onSelect={s.onSelect ? (file, ev) => s.onSelect!(file, { meta: ev.meta, shift: ev.shift }) : undefined}
            selected={s.selectedIds?.has(f.id) ?? false}
            index={i}
            indent={depth}
          />
        ) : (
          <div key={`s${i}`} className="frow skeleton" aria-hidden="true">
            <span />
          </div>
        );
      })}
      {left > 0 && (
        <div className="frow more-row" role="row">
          <button
            className="link-button"
            style={{ marginInlineStart: depth * INDENT }}
            onClick={() => setShown((n) => n + PAGE_SIZE)}
          >
            {t("Show more ({toLocaleString} left)", { toLocaleString: left.toLocaleString() })}</button>
        </div>
      )}
    </>
  );
}
