import { useState, type FormEvent } from "react";
import type { Category, Rule, RuleInput } from "../lib/api";
import { CATEGORY_LABELS } from "../lib/files";
import { useWorkspaces } from "../lib/queries";
import { useCreateRule, useDeleteRule, useRules, useTemplates, useUpdateRule } from "../lib/organize";
import { PencilIcon, TrashIcon } from "../components/icons";
import { TemplateLibrary } from "../components/organize/TemplateLibrary";
import { TemplateSelect } from "../components/organize/TemplateSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
const EMPTY: RuleInput = {
  pattern: "",
  workspace_id: null,
  category: null,
  priority: 0,
  template_id: null,
};

/** Rules give files a workspace and a category for Organize, by name. */
export function RulesPage() {
  const rules = useRules();
  const [editing, setEditing] = useState<number | null>(null);

  return (
    <>
      <header className="page-header">
        <h1>Organize rules</h1>
        <p>
          A rule gives matching files a workspace, a category, a template or any mix when Organize plans. A file's own
          workspace always wins; the highest priority rule that matches is used.
        </p>
      </header>
      <div className="page-body rules-body">
        <RuleForm key="new" initial={EMPTY} submitLabel="Add rule" />
        <p className="field-hint">
          Patterns ignore case: <code>*</code> is any text and <code>?</code> one character. With a <code>/</code>, the
          pattern matches the path inside the folder, otherwise the file name. Examples: <code>*invoice*</code>,{" "}
          <code>orbit-*.csv</code>, <code>Clients/Falcon/*</code>.
        </p>

        {rules.isError ? (
          <p className="form-error">{rules.error.message}</p>
        ) : rules.data && rules.data.length === 0 ? (
          <div className="empty-state">No rules yet.</div>
        ) : (
          <ul className="rule-list">
            {(rules.data ?? []).map((r) =>
              editing === r.id ? (
                <li key={r.id}>
                  <RuleForm initial={r} id={r.id} submitLabel="Save" onDone={() => setEditing(null)} />
                </li>
              ) : (
                <RuleRow key={r.id} rule={r} onEdit={() => setEditing(r.id)} />
              ),
            )}
          </ul>
        )}
        <TemplateLibrary />
      </div>
    </>
  );
}

function RuleRow({ rule: r, onEdit }: { rule: Rule; onEdit: () => void }) {
  const ws = useWorkspaces().data?.find((w) => w.id === r.workspace_id);
  const del = useDeleteRule();
  const template = useTemplates().data?.find((t) => t.id === r.template_id);
  return (
    <li className="rule-row">
      <code className="rule-pattern">{r.pattern}</code>
      <span className="rule-arrow">→</span>
      <span className="rule-target">
        {ws && (
          <span className="rule-ws">
            <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
            {ws.name}
          </span>
        )}
        {r.category && <span className="rule-chip">{CATEGORY_LABELS[r.category]}</span>}
        {template && (
          <span className="rule-chip" title={template.pattern}>
            {template.name}
          </span>
        )}
      </span>
      <span className="muted rule-priority" title="Higher runs first">
        Priority {r.priority}
      </span>
      <button className="icon-button" aria-label={`Edit rule ${r.pattern}`} onClick={onEdit}>
        <PencilIcon size={14} />
      </button>
      <button
        className="icon-button"
        aria-label={`Delete rule ${r.pattern}`}
        onClick={() => del.mutate(r.id)}
        disabled={del.isPending}
      >
        <TrashIcon size={14} />
      </button>
    </li>
  );
}

function RuleForm({
  initial,
  id,
  submitLabel,
  onDone,
}: {
  initial: RuleInput;
  id?: number;
  submitLabel: string;
  onDone?: () => void;
}) {
  const workspaces = (useWorkspaces().data ?? []).filter((w) => !w.archived || w.id === initial.workspace_id);
  const [v, setV] = useState<RuleInput>(initial);
  const create = useCreateRule();
  const update = useUpdateRule();
  const error = create.error ?? update.error;
  const pending = create.isPending || update.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = { ...v, pattern: v.pattern.trim() };
    if (id !== undefined) {
      update.mutate({ id, input }, { onSuccess: () => onDone?.() });
    } else {
      create.mutate(input, { onSuccess: () => setV(EMPTY) });
    }
  }

  return (
    <form className="rule-form" onSubmit={submit}>
      <input
        className="input mono"
        aria-label="Pattern"
        placeholder="*invoice*"
        value={v.pattern}
        onChange={(e) => setV({ ...v, pattern: e.target.value })}
        spellCheck={false}
        autoComplete="off"
      />
      <Select
        value={v.workspace_id === null ? "any" : String(v.workspace_id)}
        onValueChange={(x) => setV({ ...v, workspace_id: x === "any" ? null : Number(x) })}
      >
        <SelectTrigger aria-label="Workspace">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="any">Any workspace</SelectItem>
          {workspaces.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={v.category ?? "own"}
        onValueChange={(x) => setV({ ...v, category: x === "own" ? null : (x as Category) })}
      >
        <SelectTrigger aria-label="Category">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="own">Its own category</SelectItem>
          {CATEGORIES.map((c) => (
            <SelectItem key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <TemplateSelect
        value={v.template_id}
        onChange={(id) => setV({ ...v, template_id: id })}
        noneLabel="Workspace's template"
      />
      <input
        className="input rule-priority-input"
        type="number"
        aria-label="Priority"
        title="Priority: higher runs first"
        value={v.priority}
        onChange={(e) => setV({ ...v, priority: Number(e.target.value) || 0 })}
      />
      {onDone && (
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      )}
      <button
        type="submit"
        className="btn primary"
        disabled={
          !v.pattern.trim() || (v.workspace_id === null && v.category === null && v.template_id === null) || pending
        }
      >
        {submitLabel}
      </button>
      {error && (
        <p className="form-error rule-error" role="alert">
          {error.message}
        </p>
      )}
    </form>
  );
}
