import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { ApplyReport, OrganizeScope, PlanItem } from "../../lib/api";
import { useRoots, useWorkspaces } from "../../lib/queries";
import { plural } from "../../lib/format";
import { useApply, usePlan, useUndo } from "../../lib/organize";
import { toast } from "../../lib/toast";
import { ArrowIcon, XIcon } from "../icons";
import { Checkbox } from "@/components/ui/checkbox";

const ROW_LIMIT = 400;

/** The Organize preview: template, counts, before → after, then Apply. */
export function OrganizeDialog({
  scope,
  title,
  onClose,
}: {
  scope: OrganizeScope;
  /** What is organized: a folder path or a workspace name. */
  title: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [template, setTemplate] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<ApplyReport | null>(null);
  const plan = usePlan(scope, template, result === null);
  const apply = useApply();
  const undo = useUndo();
  const roots = useRoots().data;
  const workspaces = useWorkspaces().data;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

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

  function run() {
    if (!p || chosen.length === 0) return;
    apply.mutate(
      { items: chosen, template: p.template },
      { onSuccess: setResult, onError: (e) => toast(e.message, { error: true }) },
    );
  }

  const shown = (i: PlanItem, path: string) => {
    const root = rootName.get(i.root_id);
    return root ? `${root}/${path}` : path;
  };

  return (
    <dialog
      ref={ref}
      className="dialog organize-dialog"
      aria-labelledby="organize-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !apply.isPending) onClose();
      }}
    >
      <div className="organize-head">
        <div className="organize-head-text">
          <h2 id="organize-title">
            Organize <span className="mono">{title}</span>
          </h2>
          <p>
            {result
              ? "Done. Undo puts the whole batch back."
              : "Managed folder. This is the plan only: nothing has moved yet."}
          </p>
        </div>
        <button className="icon-button bordered" aria-label="Close" onClick={onClose} disabled={apply.isPending}>
          <XIcon size={16} />
        </button>
      </div>

      {result ? (
        <ApplyResult
          result={result}
          undoing={undo.isPending}
          onUndo={() =>
            Promise.all(result.batches.map((b) => undo.mutateAsync(b)))
              .then((reports) => {
                const left = reports.flatMap((r) => r.skipped);
                toast(
                  left.length
                    ? `Put back ${plural(reports.reduce((n, r) => n + r.restored, 0), "file")}; ${left.length} changed since and stayed`
                    : "Everything is back where it was",
                  { error: left.length > 0 },
                );
                onClose();
              })
              .catch((e: Error) => toast(e.message, { error: true }))
          }
          onClose={onClose}
        />
      ) : (
        <>
          <div className="organize-template">
            <label htmlFor="organize-template">Template</label>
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
              title="Placeholders: {workspace}, {category}, {year}, {name}"
            />
            <button
              className="btn"
              onClick={() => {
                onClose();
                navigate("/rules");
              }}
            >
              Edit rules
            </button>
          </div>

          {plan.isError ? (
            <p className="form-error" role="alert">
              {plan.error.message}
            </p>
          ) : (
            <>
              <div className="organize-counts">
                <Count n={p?.moves} label="files move" accent />
                <Count n={p?.renames} label={p?.renames === 1 ? "rename" : "renames"} />
                <Count n={p?.conflicts} label="name conflicts, numbered" warn />
                <Count
                  n={p?.unassigned}
                  label="left in place, no workspace"
                  title="Give these files a workspace, or add a rule, to organize them too"
                />
              </div>

              <div className="organize-table" aria-busy={plan.isFetching}>
                <div className="organize-row organize-row-head">
                  <Checkbox
                    aria-label="Include every change"
                    checked={
                      items.length > 0 && excluded.size === 0
                        ? true
                        : excluded.size > 0 && excluded.size < items.length
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={(c) => setExcluded(c === true ? new Set() : new Set(items.map((i) => i.file_id)))}
                    disabled={items.length === 0}
                  />
                  <span>Before</span>
                  <span />
                  <span>After</span>
                  <span>Note</span>
                </div>
                <div className="organize-rows">
                  {plan.isPending ? (
                    <div className="organize-empty">Making the plan…</div>
                  ) : items.length === 0 ? (
                    <div className="organize-empty">
                      Nothing to move: every file with a workspace is already where the template puts it.
                    </div>
                  ) : (
                    items.slice(0, ROW_LIMIT).map((i) => {
                      const off = excluded.has(i.file_id);
                      const slash = i.to.lastIndexOf("/");
                      return (
                        <label key={i.file_id} className={off ? "organize-row off" : "organize-row"}>
                          <Checkbox
                            checked={!off}
                            onCheckedChange={() => toggle(i.file_id)}
                            aria-label={`Include ${i.from}`}
                          />
                          <span className="mono from" title={shown(i, i.from)}>
                            {shown(i, i.from)}
                          </span>
                          <ArrowIcon size={14} className="organize-arrow" />
                          <span className="mono to" title={shown(i, i.to)}>
                            {shown(i, i.to.slice(0, slash + 1))}
                            <b>{i.to.slice(slash + 1)}</b>
                          </span>
                          <span className={i.numbered ? "note warn-text" : "note"}>{note(i, wsName)}</span>
                        </label>
                      );
                    })
                  )}
                </div>
                <div className="organize-foot">
                  {items.length > ROW_LIMIT
                    ? `Showing ${ROW_LIMIT} of ${items.length} · grouped by workspace`
                    : items.length > 0
                      ? `${plural(items.length, "change")} · grouped by workspace`
                      : p
                        ? `${plural(p.in_place, "file")} already in place`
                        : ""}
                  {excluded.size > 0 && ` · ${excluded.size} left out`}
                </div>
              </div>
            </>
          )}

          <div className="organize-actions">
            <p>No file is deleted or overwritten. Undo puts the whole batch back.</p>
            <button className="btn" onClick={onClose} disabled={apply.isPending}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={run}
              disabled={!p || chosen.length === 0 || apply.isPending || plan.isFetching}
            >
              {apply.isPending ? "Moving…" : `Apply ${plural(chosen.length, "change")}`}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

function note(i: PlanItem, wsName: Map<number, string>) {
  const base = i.numbered
    ? "Name taken, numbered"
    : i.change === "move"
      ? "Move"
      : i.change === "rename"
        ? "Rename"
        : "Move + rename";
  return i.by_rule ? `${base} · ${wsName.get(i.workspace_id) ?? "rule"}` : base;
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
  onUndo,
  onClose,
}: {
  result: ApplyReport;
  undoing: boolean;
  onUndo: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="organize-counts two">
        <Count n={result.done} label={result.done === 1 ? "file moved" : "files moved"} accent />
        <Count n={result.skipped.length} label="skipped, changed since the plan" warn />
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
        <p>Each move is logged. You can also undo this batch later from the folder's History.</p>
        {result.batches.length > 0 && (
          <button className="btn" onClick={onUndo} disabled={undoing}>
            {undoing ? "Undoing…" : "Undo"}
          </button>
        )}
        <button className="btn primary" onClick={onClose} data-autofocus>
          Done
        </button>
      </div>
    </>
  );
}
