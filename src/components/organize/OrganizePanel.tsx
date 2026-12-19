import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { ApplyReport, OrganizeScope, PlanItem } from "../../lib/api";
import { useRoots, useWorkspaces } from "../../lib/queries";
import { plural } from "../../lib/format";
import { useApply, usePlan, useTemplates, useUndoBatches } from "../../lib/organize";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setLastBatch, useUndone } from "../../lib/lastBatch";
import { toast } from "../../lib/toast";
import { ArrowIcon, ChevronRightIcon, FolderIcon, XIcon } from "../icons";
import { Checkbox } from "@/components/ui/checkbox";

import { t } from "../../i18n";
const ROW_LIMIT = 400;

type TreeNode = { key: string; name: string; count: number; children: TreeNode[] };

/** Where each change ends up, as a tree: the folder it lands in, with how many files go there. */
function buildTree(paths: string[]): TreeNode[] {
  const top: TreeNode[] = [];
  const index = new Map<string, TreeNode>();
  for (const p of paths) {
    let level = top;
    let acc = "";
    for (const seg of p.split("/").filter(Boolean)) {
      acc = acc ? `${acc}/${seg}` : seg;
      let n = index.get(acc);
      if (!n) {
        n = { key: acc, name: seg, count: 0, children: [] };
        index.set(acc, n);
        level.push(n);
      }
      n.count++;
      level = n.children;
    }
  }
  const sort = (l: TreeNode[]) => {
    l.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    l.forEach((n) => sort(n.children));
  };
  sort(top);
  return top;
}

/**
 * The Organize plan: template, counts, before → after, then approve.
 * `dialog` fills a modal; `tab` sits in a page and adds a tree of destination folders.
 */
export function OrganizePanel({
  scope,
  title,
  variant,
  onClose,
  onBusyChange,
  hideTemplate = false,
}: {
  scope: OrganizeScope;
  /** What is organized: a folder path or a workspace name. */
  title: string;
  variant: "dialog" | "tab";
  /** Dialog: close it. Tab: back to the plan after a result. */
  onClose: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** The page picks the template itself (a workspace's own), so no template box here. */
  hideTemplate?: boolean;
}) {
  const navigate = useNavigate();
  const isTab = variant === "tab";
  const [template, setTemplate] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<ApplyReport | null>(null);
  const [dir, setDir] = useState<string | null>(null);
  const plan = usePlan(scope, template, result === null);
  const apply = useApply();
  const undo = useUndoBatches();
  const undone = useUndone();
  const roots = useRoots().data;
  const workspaces = useWorkspaces().data;
  const saved = useTemplates().data ?? [];

  useEffect(() => {
    onBusyChange?.(apply.isPending);
  }, [apply.isPending, onBusyChange]);

  // The Undo bar can put this result's batches back while it is on screen;
  // then the result is stale, so go back to a fresh plan.
  if (result && result.batches.length > 0 && result.batches.every((b) => undone.has(b))) setResult(null);

  // The template box starts with what the plan used.
  if (draft === null && plan.data) setDraft(plan.data.template);

  const rootName = useMemo(() => new Map((roots ?? []).map((r) => [r.id, r.name])), [roots]);
  const wsName = useMemo(() => new Map((workspaces ?? []).map((w) => [w.id, w.name])), [workspaces]);

  const items = useMemo(() => {
    const list = [...(plan.data?.items ?? [])];
    // Grouped by workspace, then by where they are now.
    return list.sort(
      (a, b) =>
        (wsName.get(a.workspace_id) ?? "").localeCompare(wsName.get(b.workspace_id) ?? "") ||
        a.from.localeCompare(b.from),
    );
  }, [plan.data, wsName]);
  const chosen = items.filter((i) => !excluded.has(i.file_id));
  const p = plan.data;

  const shown = (i: PlanItem, path: string) => {
    const root = rootName.get(i.root_id);
    return root ? `${root}/${path}` : path;
  };
  const destDir = (i: PlanItem) => shown(i, i.to.slice(0, Math.max(0, i.to.lastIndexOf("/")))).replace(/\/$/, "");

  const tree = useMemo(
    () => (isTab ? buildTree(items.map((i) => destDir(i))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, rootName, isTab],
  );
  // A folder that disappears from the plan (after editing the template) goes back to All.
  const activeDir = dir !== null && items.some((i) => inDir(destDir(i), dir)) ? dir : null;
  const visible = activeDir === null ? items : items.filter((i) => inDir(destDir(i), activeDir));
  const allOn = visible.length > 0 && visible.every((i) => !excluded.has(i.file_id));
  const someOn = visible.some((i) => !excluded.has(i.file_id));

  function commitTemplate() {
    if (draft !== null && draft.trim() && draft.trim() !== (template ?? p?.template)) {
      setTemplate(draft.trim());
    }
  }

  function toggle(id: number) {
    setExcluded((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function toggleVisible(on: boolean) {
    setExcluded((s) => {
      const next = new Set(s);
      for (const i of visible) {
        if (on) next.delete(i.file_id);
        else next.add(i.file_id);
      }
      return next;
    });
  }

  function run() {
    if (!p || chosen.length === 0) return;
    apply.mutate(
      { items: chosen, template: p.template },
      {
        onSuccess: (r) => {
          setResult(r);
          setLastBatch({ batches: r.batches, done: r.done });
        },
        onError: (e) => toast(e.message, { error: true }),
      },
    );
  }

  const head = (
    <div className="organize-head">
      <div className="organize-head-text">
        {isTab ? (
          <p>
            {result
              ? t("Done. Undo puts the whole batch back.")
              : t("This is the plan only: nothing has moved until you approve it.")}
          </p>
        ) : (
          <>
            <h2 id="organize-title">
              {t("Organize")}{" "}<span className="mono">{title}</span>
            </h2>
            <p>
              {result
                ? t("Done. Undo puts the whole batch back.")
                : t("Managed folder. This is the plan only: nothing has moved yet.")}
            </p>
          </>
        )}
      </div>
      {!isTab && (
        <button className="icon-button bordered" aria-label={t("Close")} onClick={onClose} disabled={apply.isPending}>
          <XIcon size={16} />
        </button>
      )}
    </div>
  );

  if (result) {
    return (
      <>
        {head}
        <ApplyResult
          result={result}
          undoing={undo.pending}
          doneLabel={isTab ? t("Back to plan") : t("Done")}
          onUndo={() =>
            void undo.run(result.batches).then((ok) => {
              if (!ok) return;
              setLastBatch(null);
              if (isTab) setResult(null);
              onClose();
            })
          }
          onClose={() => {
            if (isTab) setResult(null);
            onClose();
          }}
        />
      </>
    );
  }

  const table = (
    <div className="organize-table" aria-busy={plan.isFetching}>
      <div className="organize-row organize-row-head">
        <Checkbox
          aria-label={t("Include every change")}
          checked={allOn ? true : someOn ? "indeterminate" : false}
          onCheckedChange={(c) => toggleVisible(c === true)}
          disabled={visible.length === 0}
        />
        <span>{t("Before")}</span>
        <span />
        <span>{t("After")}</span>
        <span>{t("Note")}</span>
      </div>
      <div className="organize-rows">
        {plan.isPending ? (
          <div className="organize-empty">{t("Making the plan…")}</div>
        ) : items.length === 0 ? (
          <div className="organize-empty">
            {t("Nothing to move: every file with a workspace is already where the template puts it.")}</div>
        ) : (
          visible.slice(0, ROW_LIMIT).map((i) => {
            const off = excluded.has(i.file_id);
            const slash = i.to.lastIndexOf("/");
            return (
              <label key={i.file_id} className={off ? "organize-row off" : "organize-row"}>
                <Checkbox checked={!off} onCheckedChange={() => toggle(i.file_id)} aria-label={t("Include {from}", { from: i.from })} />
                <MidPath className="from" path={shown(i, i.from)} />
                <ArrowIcon size={14} className="organize-arrow" />
                <MidPath className="to" path={shown(i, i.to)} boldFrom={shown(i, i.to.slice(0, slash + 1)).length} />
                <span className={i.numbered ? "note warn-text" : "note"}>{note(i, wsName)}</span>
              </label>
            );
          })
        )}
      </div>
      <div className="organize-foot">
        {visible.length > ROW_LIMIT
          ? t("Showing {ROW_LIMIT} of {v} · grouped by workspace", { ROW_LIMIT, v: visible.length })
          : visible.length > 0
            ? t("{changes} · grouped by workspace", { changes: plural(visible.length, "change") })
            : p
              ? t("{files} already in place", { files: plural(p.in_place, "file") })
              : ""}
        {excluded.size > 0 && t(" · {size} left out", { size: excluded.size })}
      </div>
    </div>
  );

  return (
    <>
      {head}

      <div className="organize-template">
        {!hideTemplate && (
          <>
            <label htmlFor="organize-template">{t("Template")}</label>
            <input
              id="organize-template"
              className="input mono"
              value={draft ?? ""}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitTemplate}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitTemplate();
                }
              }}
              spellCheck={false}
              autoComplete="off"
              title={t("Placeholders: {workspace}, {category}, {year}, {name}")}
            />
            {saved.length > 0 && (
              <Select
                value={saved.find((t) => t.pattern === (draft ?? "").trim())?.pattern ?? ""}
                onValueChange={(pattern) => {
                  setDraft(pattern);
                  setTemplate(pattern);
                }}
              >
                <SelectTrigger aria-label={t("Saved templates")} className="organize-template-saved">
                  <SelectValue placeholder={t("Saved templates")} />
                </SelectTrigger>
                <SelectContent>
                  {saved.map((t) => (
                    <SelectItem key={t.id} value={t.pattern}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </>
        )}
        <button
          className="btn"
          onClick={() => {
            if (!isTab) onClose();
            navigate("/rules");
          }}
        >
          {t("Edit rules")}</button>
      </div>

      {plan.isError ? (
        <p className="form-error" role="alert">
          {plan.error.message}
        </p>
      ) : (
        <>
          <div className="organize-counts">
            <Count n={p?.moves} label={t("files move")} accent />
            <Count n={p?.renames} label={p?.renames === 1 ? t("rename") : t("renames")} />
            <Count n={p?.conflicts} label={t("name conflicts, numbered")} warn />
            <Count
              n={p?.unassigned}
              label={t("left in place, no workspace")}
              title={t("Give these files a workspace, or add a rule, to organize them too")}
            />
          </div>

          {isTab && items.length > 0 ? (
            <div className="organize-split">
              <nav className="organize-tree" aria-label={t("Where files will go")}>
                <button
                  className={activeDir === null ? "tree-node active" : "tree-node"}
                  aria-pressed={activeDir === null}
                  onClick={() => setDir(null)}
                >
                  <span className="ellipsis">{t("All changes")}</span>
                  <span className="count">{items.length}</span>
                </button>
                {tree.map((n) => (
                  <TreeItem key={n.key} node={n} depth={0} active={activeDir} onPick={setDir} />
                ))}
              </nav>
              {table}
            </div>
          ) : (
            table
          )}
        </>
      )}

      <div className="organize-actions">
        <p>{t("No file is deleted or overwritten. Undo puts the whole batch back.")}</p>
        {!isTab && (
          <button className="btn" onClick={onClose} disabled={apply.isPending}>
            {t("Cancel")}</button>
        )}
        <button
          className="btn primary"
          onClick={run}
          disabled={!p || chosen.length === 0 || apply.isPending || plan.isFetching}
        >
          {apply.isPending ? t("Moving…") : t("Approve & apply {chosen}", { chosen: changeSummary(chosen) })}
        </button>
      </div>
    </>
  );
}

const inDir = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`);

function TreeItem({
  node,
  depth,
  active,
  onPick,
}: {
  node: TreeNode;
  depth: number;
  active: string | null;
  onPick: (key: string) => void;
}) {
  // Folders start open: the point is to see where everything lands.
  const [open, setOpen] = useState(true);
  const has = node.children.length > 0;
  return (
    <>
      <div className={active === node.key ? "tree-row active" : "tree-row"} style={{ paddingLeft: 4 + depth * 14 }}>
        <button
          className="tree-chev"
          aria-label={open ? t("Collapse {name}", { name: node.name }) : t("Expand {name}", { name: node.name })}
          aria-expanded={has ? open : undefined}
          onClick={() => setOpen(!open)}
          disabled={!has}
        >
          {has && <ChevronRightIcon size={12} className={open ? "chev open" : "chev"} />}
        </button>
        <button
          className="tree-node"
          aria-pressed={active === node.key}
          onClick={() => onPick(node.key)}
          title={node.key}
        >
          <FolderIcon size={13} />
          <span className="ellipsis">{node.name}</span>
          <span className="count">{node.count}</span>
        </button>
      </div>
      {open &&
        node.children.map((c) => <TreeItem key={c.key} node={c} depth={depth + 1} active={active} onPick={onPick} />)}
    </>
  );
}

function note(i: PlanItem, wsName: Map<number, string>) {
  const base = i.numbered
    ? t("Name taken, numbered")
    : i.change === "move"
      ? t("Move")
      : i.change === "rename"
        ? t("Rename")
        : t("Move + rename");
  return i.by_rule ? `${base} · ${wsName.get(i.workspace_id) ?? t("rule")}` : base;
}

function Count({
  n,
  label,
  accent,
  warn,
  title,
}: {
  n: number | undefined;
  label: string;
  accent?: boolean;
  warn?: boolean;
  title?: string;
}) {
  return (
    <div className={accent ? "organize-count accent" : "organize-count"} title={title}>
      <div className={warn && n ? "organize-count-n warn-text" : "organize-count-n"}>{n ?? "–"}</div>
      <div className="organize-count-label">{label}</div>
    </div>
  );
}

function ApplyResult({
  result,
  undoing,
  doneLabel,
  onUndo,
  onClose,
}: {
  result: ApplyReport;
  undoing: boolean;
  doneLabel: string;
  onUndo: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="organize-counts two">
        <Count n={result.done} label={result.done === 1 ? t("file moved") : t("files moved")} accent />
        <Count n={result.skipped.length} label={t("skipped, changed since the plan")} warn />
      </div>
      {result.skipped.length > 0 && (
        <div className="organize-table">
          <div className="organize-rows">
            {result.skipped.map((s) => (
              <div key={s.path} className="organize-skip">
                <span className="mono">{s.path}</span>
                <span className="warn-text">{s.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="organize-actions">
        <p>{t("Each move is logged. You can also undo this batch later from the folder's History.")}</p>
        {result.batches.length > 0 && (
          <button className="btn" onClick={onUndo} disabled={undoing}>
            {undoing ? t("Undoing…") : t("Undo")}
          </button>
        )}
        <button className="btn primary" onClick={onClose} data-autofocus>
          {doneLabel}
        </button>
      </div>
    </>
  );
}

/** How much of a path's end stays when it is cut: enough for the name's differing part and its extension. */
const KEEP_END = 18;

/**
 * A path cut in the middle, not at the end, so names that start alike stay
 * apart and the extension shows: "Downloads/WhatsApp Image…at 21.04.12.jpeg".
 * Text from `boldFrom` on (the new name) is bold.
 */
function MidPath({ path, className, boldFrom }: { path: string; className: string; boldFrom?: number }) {
  const cut = Math.max(0, path.length - KEEP_END);
  const part = (from: number, to: number) => {
    if (boldFrom === undefined || boldFrom >= to) return path.slice(from, to);
    if (boldFrom <= from) return <b>{path.slice(from, to)}</b>;
    return (
      <>
        {path.slice(from, boldFrom)}
        <b>{path.slice(boldFrom, to)}</b>
      </>
    );
  };
  return (
    <span className={`mono mid-path ${className}`} title={path}>
      <span className="mid-start">{part(0, cut)}</span>
      <span className="mid-end">{part(cut, path.length)}</span>
    </span>
  );
}

/** "3 moves, 2 renames": what approving does, by kind. A move that also renames counts as both. */
function changeSummary(items: PlanItem[]) {
  const moves = items.filter((i) => i.change !== "rename").length;
  const renames = items.filter((i) => i.change !== "move").length;
  const parts = [moves > 0 && plural(moves, "move"), renames > 0 && plural(renames, "rename")].filter(Boolean);
  return parts.join(t(" and "));
}
