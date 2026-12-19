import { useRef, useState, type FormEvent } from "react";
import type { SavedTemplate, TemplateInput } from "../../lib/api";
import { plural } from "../../lib/format";
import { useCreateTemplate, useDeleteTemplate, useTemplates, useUpdateTemplate } from "../../lib/organize";
import { PencilIcon, TrashIcon } from "../icons";

import { t, tx } from "../../i18n";
const EMPTY: TemplateInput = { name: "", pattern: "" };

/** Every placeholder the Organizer understands (see `PLACEHOLDERS` in organizer/mod.rs). */
const PLACEHOLDERS: { key: string; what: string }[] = [
  { key: "workspace", what: "The workspace's folder, like Clients/Example Co" },
  { key: "category", what: "The file's kind: Contracts, Finance, Documents, Images, Code, Archives, Media or Other" },
  { key: "year", what: "The year the file was last changed, like 2026, or Undated" },
  { key: "name", what: "The file's own name, like invoice.pdf. Only in the last part" },
];

/** Named templates: make one once, then pick it on a rule or a workspace. */
export function TemplateLibrary() {
  const templates = useTemplates();
  const [editing, setEditing] = useState<number | null>(null);

  return (
    <section className="template-library" aria-labelledby="template-library-title">
      <h2 id="template-library-title">{t("Templates")}</h2>
      <p className="field-hint">
        {tx("A template says where files go. Use {workspace}, {category}, {year} and {name}, ending with {name2}. A rule's template wins over its workspace's, and that wins over the general one in the Organize panel.", {
          workspace: <code>{"{workspace}"}</code>,
          category: <code>{"{category}"}</code>,
          year: <code>{"{year}"}</code>,
          name: <code>{"{name}"}</code>,
          name2: <code>{"{name}"}</code>,
        })}
      </p>
      <TemplateForm key="new" initial={EMPTY} submitLabel={t("Add template")} />
      {templates.isError ? (
        <p className="form-error">{templates.error.message}</p>
      ) : templates.data && templates.data.length === 0 ? (
        <div className="empty-state">{t("No templates yet.")}</div>
      ) : (
        <ul className="rule-list">
          {(templates.data ?? []).map((tpl) =>
            editing === tpl.id ? (
              <li key={tpl.id}>
                <TemplateForm initial={tpl} id={tpl.id} submitLabel={t("Save")} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <TemplateRow key={tpl.id} template={tpl} onEdit={() => setEditing(tpl.id)} />
            ),
          )}
        </ul>
      )}
    </section>
  );
}

function TemplateRow({ template: tpl, onEdit }: { template: SavedTemplate; onEdit: () => void }) {
  const del = useDeleteTemplate();
  return (
    <li className="rule-row">
      <strong className="template-name">{tpl.name}</strong>
      <code className="rule-pattern">{tpl.pattern}</code>
      <span className="muted rule-priority">{tpl.used_by > 0 ? t("Used {times}", { times: plural(tpl.used_by, "time") }) : t("Not used")}</span>
      <button className="icon-button" aria-label={t("Edit template {name}", { name: tpl.name })} onClick={onEdit}>
        <PencilIcon size={14} />
      </button>
      <button
        className="icon-button"
        aria-label={t("Delete template {name}", { name: tpl.name })}
        title={tpl.used_by > 0 ? t("Rules and workspaces using it go back to the general template") : undefined}
        onClick={() => del.mutate(tpl.id)}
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
  const patternRef = useRef<HTMLInputElement>(null);
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const error = create.error ?? update.error;
  const pending = create.isPending || update.isPending;

  /** Puts a placeholder where the cursor is in the template box. */
  function insert(key: string) {
    const el = patternRef.current;
    const token = `{${key}}`;
    const start = el?.selectionStart ?? v.pattern.length;
    const end = el?.selectionEnd ?? v.pattern.length;
    const pattern = v.pattern.slice(0, start) + token + v.pattern.slice(end);
    setV({ ...v, pattern });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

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
        aria-label={t("Template name")}
        placeholder={t("Invoices by year")}
        value={v.name}
        onChange={(e) => setV({ ...v, name: e.target.value })}
        autoComplete="off"
      />
      <input
        ref={patternRef}
        className="input mono"
        aria-label={t("Template")}
        placeholder={t("{workspace}/Invoices/{year}/{name}")}
        value={v.pattern}
        onChange={(e) => setV({ ...v, pattern: e.target.value })}
        spellCheck={false}
        autoComplete="off"
      />
      {onDone && (
        <button type="button" className="btn" onClick={onDone}>
          {t("Cancel")}</button>
      )}
      <button type="submit" className="btn primary" disabled={!v.name.trim() || !v.pattern.trim() || pending}>
        {submitLabel}
      </button>
      <ul className="placeholder-list" aria-label={t("Placeholders")}>
        {PLACEHOLDERS.map((p) => (
          <li key={p.key}>
            <button
              type="button"
              className="chip mono"
              title={t("Add {placeholder} to the template", { placeholder: `{${p.key}}` })}
              onClick={() => insert(p.key)}
            >
              {`{${p.key}}`}
            </button>
            <span className="muted">{t(p.what)}</span>
          </li>
        ))}
      </ul>
      {error && (
        <p className="form-error rule-error" role="alert">
          {error.message}
        </p>
      )}
    </form>
  );
}
