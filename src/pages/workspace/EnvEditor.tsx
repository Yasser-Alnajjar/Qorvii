import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import type { EnvVar, Workspace } from "../../lib/api";
import { useUpdateWorkspace } from "../../lib/queries";
import { ENV_KEY_RE, parseDotenv } from "../../lib/workspace";
import { PlusIcon, XIcon } from "../../components/icons";

import { t, tx } from "../../i18n";
type Row = EnvVar & { rid: number };

let nextRid = 1;
const toRows = (env: EnvVar[]): Row[] => env.map((v) => ({ ...v, rid: nextRid++ }));
const blankRow = (): Row => ({ key: "", value: "", rid: nextRid++ });

/** Rows that will be saved: blank rows are dropped, keys trimmed. */
function normalize(rows: Row[]): EnvVar[] {
  return rows
    .filter((r) => r.key.trim() !== "" || r.value !== "")
    .map((r) => ({ key: r.key.trim(), value: r.value }));
}

function rowErrors(rows: Row[]): Map<number, string> {
  const errors = new Map<number, string>();
  const seen = new Set<string>();
  for (const r of rows) {
    const key = r.key.trim();
    if (key === "" && r.value === "") continue;
    if (key === "") errors.set(r.rid, t("Needs a name"));
    else if (!ENV_KEY_RE.test(key)) errors.set(r.rid, t("Use letters, digits and _, not starting with a digit"));
    else if (seen.has(key)) errors.set(r.rid, t("{key} is already set above", { key }));
    seen.add(key);
  }
  return errors;
}

export function EnvEditor({ ws }: { ws: Workspace }) {
  const [rows, setRows] = useState<Row[]>(() => (ws.env.length ? toRows(ws.env) : [blankRow()]));
  const update = useUpdateWorkspace();
  const listRef = useRef<HTMLDivElement>(null);

  const draft = normalize(rows);
  const dirty = JSON.stringify(draft) !== JSON.stringify(ws.env);
  const errors = rowErrors(rows);
  const canSave = dirty && errors.size === 0 && !update.isPending;

  const edit = (rid: number, patch: Partial<EnvVar>) => {
    update.reset();
    setRows((rs) => rs.map((r) => (r.rid === rid ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setRows((rs) => [...rs, blankRow()]);
    // Focus the new row's name once it renders.
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLInputElement>("input[data-key]");
      inputs?.[inputs.length - 1]?.focus();
    });
  };

  const remove = (rid: number) => {
    update.reset();
    setRows((rs) => {
      const next = rs.filter((r) => r.rid !== rid);
      return next.length ? next : [blankRow()];
    });
  };

  const pasteInto = (rid: number, e: ClipboardEvent<HTMLInputElement>) => {
    // `A=b` lines split into rows; anything else pastes normally.
    const parsed = parseDotenv(e.clipboardData.getData("text"));
    if (!parsed) return;
    e.preventDefault();
    update.reset();
    setRows((rs) => {
      const i = rs.findIndex((r) => r.rid === rid);
      const target = rs[i];
      const replaceTarget = target && target.key.trim() === "" && target.value === "";
      const incoming = toRows(parsed);
      return [...rs.slice(0, replaceTarget ? i : i + 1), ...incoming, ...rs.slice(i + 1)];
    });
  };

  const save = () => {
    if (!canSave) return;
    update.mutate(
      { id: ws.id, patch: { env: draft } },
      { onSuccess: (saved) => setRows(saved.env.length ? toRows(saved.env) : [blankRow()]) },
    );
  };

  const discard = () => {
    update.reset();
    setRows(ws.env.length ? toRows(ws.env) : [blankRow()]);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  };

  return (
    <section className="env-editor" aria-labelledby="env-title" onKeyDown={onKeyDown}>
      <div className="env-intro">
        <h2 id="env-title">{t("Environment variables")}</h2>
        <p className="muted">
          {tx("Scripts in this workspace get these as environment variables. Values are stored as plain text, so keep passwords and tokens for secrets in the keychain (M6). Paste a {env} file into a name field to add many at once.", { env: <span className="mono">.env</span> })}
        </p>
      </div>

      <div className="env-table" ref={listRef}>
        <div className="env-head" aria-hidden="true">
          <span>{t("Name")}</span>
          <span>{t("Value")}</span>
          <span />
        </div>
        {rows.map((r, i) => {
          const err = errors.get(r.rid);
          return (
            <div className="env-row" key={r.rid}>
              <input
                data-key
                className="input mono"
                value={r.key}
                placeholder={i === 0 ? "API_URL" : "NAME"}
                aria-label={t("Name of variable {v}", { v: i + 1 })}
                aria-invalid={!!err}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                onChange={(e) => edit(r.rid, { key: e.target.value })}
                onPaste={(e) => pasteInto(r.rid, e)}
              />
              <input
                className="input mono"
                value={r.value}
                placeholder={i === 0 ? "https://staging.example.com" : t("value")}
                aria-label={t("Value of {name}", { name: r.key.trim() || t("variable {n}", { n: i + 1 }) })}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                onChange={(e) => edit(r.rid, { value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && i === rows.length - 1) {
                    e.preventDefault();
                    addRow();
                  }
                }}
              />
              <button
                className="icon-button"
                aria-label={t("Remove {name}", { name: r.key.trim() || t("variable {n}", { n: i + 1 }) })}
                title={t("Remove")}
                onClick={() => remove(r.rid)}
              >
                <XIcon size={14} />
              </button>
              {err && <p className="env-row-error">{err}</p>}
            </div>
          );
        })}
      </div>

      <div className="env-actions">
        <button className="btn" onClick={addRow}>
          <PlusIcon size={14} />
          {t("Add variable")}</button>
        {update.error && (
          <p className="form-error" role="alert">
            {update.error.message}
          </p>
        )}
        <span className="spacer" />
        {dirty && (
          <>
            <span className="muted small">{t("Unsaved changes")}</span>
            <button className="btn" onClick={discard} disabled={update.isPending}>
              {t("Discard")}</button>
          </>
        )}
        <button className="btn primary" onClick={save} disabled={!canSave}>
          {t("Save")}</button>
      </div>
    </section>
  );
}
