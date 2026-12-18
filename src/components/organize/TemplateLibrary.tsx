import { useState, type FormEvent } from "react";
import type { SavedTemplate, TemplateInput } from "../../lib/api";
import { plural } from "../../lib/format";
import { useCreateTemplate, useDeleteTemplate, useTemplates, useUpdateTemplate } from "../../lib/organize";
import { PencilIcon, TrashIcon } from "../icons";

const EMPTY: TemplateInput = { name: "", pattern: "" };

/** Named templates: make one once, then pick it on a rule or a workspace. */
export function TemplateLibrary() {
  const templates = useTemplates();
  const [editing, setEditing] = useState<number | null>(null);

  return (
    <section className="template-library" aria-labelledby="template-library-title">
      <h2 id="template-library-title">Templates</h2>
      <p className="field-hint">
        A template says where files go. Use <code>{"{workspace}"}</code>, <code>{"{category}"}</code>,{" "}
        <code>{"{year}"}</code> and <code>{"{name}"}</code>, ending with <code>{"{name}"}</code>. A rule's template wins
        over its workspace's, and that wins over the general one in the Organize panel.
      </p>
      <TemplateForm key="new" initial={EMPTY} submitLabel="Add template" />
      {templates.isError ? (
        <p className="form-error">{templates.error.message}</p>
      ) : templates.data && templates.data.length === 0 ? (
        <div className="empty-state">No templates yet.</div>
      ) : (
        <ul className="rule-list">
          {(templates.data ?? []).map((t) =>
            editing === t.id ? (
              <li key={t.id}>
                <TemplateForm initial={t} id={t.id} submitLabel="Save" onDone={() => setEditing(null)} />
              </li>
            ) : (
              <TemplateRow key={t.id} template={t} onEdit={() => setEditing(t.id)} />
            ),
          )}
        </ul>
      )}
    </section>
  );
}

function TemplateRow({ template: t, onEdit }: { template: SavedTemplate; onEdit: () => void }) {
  const del = useDeleteTemplate();
  return (
    <li className="rule-row">
      <strong className="template-name">{t.name}</strong>
      <code className="rule-pattern">{t.pattern}</code>
      <span className="muted rule-priority">{t.used_by > 0 ? `Used ${plural(t.used_by, "time")}` : "Not used"}</span>
      <button className="icon-button" aria-label={`Edit template ${t.name}`} onClick={onEdit}>
        <PencilIcon size={14} />
      </button>
      <button
        className="icon-button"
        aria-label={`Delete template ${t.name}`}
        title={t.used_by > 0 ? "Rules and workspaces using it go back to the general template" : undefined}
        onClick={() => del.mutate(t.id)}
        disabled={del.isPending}
      >
        <TrashIcon size={14} />
      </button>
    </li>
  );
}

function TemplateForm({
  initial,
  id,
  submitLabel,
  onDone,
}: {
  initial: TemplateInput;
  id?: number;
  submitLabel: string;
  onDone?: () => void;
}) {
  const [v, setV] = useState<TemplateInput>({
    name: initial.name,
    pattern: initial.pattern,
  });
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const error = create.error ?? update.error;
  const pending = create.isPending || update.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = { name: v.name.trim(), pattern: v.pattern.trim() };
    if (id !== undefined) {
      update.mutate({ id, input }, { onSuccess: () => onDone?.() });
    } else {
      create.mutate(input, { onSuccess: () => setV(EMPTY) });
    }
  }

  return (
    <form className="template-form" onSubmit={submit}>
      <input
        className="input"
        aria-label="Template name"
        placeholder="Invoices by year"
        value={v.name}
        onChange={(e) => setV({ ...v, name: e.target.value })}
        autoComplete="off"
      />
      <input
        className="input mono"
        aria-label="Template"
        placeholder="{workspace}/Invoices/{year}/{name}"
        value={v.pattern}
        onChange={(e) => setV({ ...v, pattern: e.target.value })}
        spellCheck={false}
        autoComplete="off"
      />
      {onDone && (
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      )}
      <button type="submit" className="btn primary" disabled={!v.name.trim() || !v.pattern.trim() || pending}>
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
