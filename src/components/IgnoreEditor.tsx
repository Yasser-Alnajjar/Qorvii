import { useId, useState } from "react";
import { api } from "../lib/api";
import { useIgnoreList, useSetIgnoreList } from "../lib/queries";

import { t, tx } from "../i18n";
/** The ignore list shared by every folder. Saving rescans them all. */
export function IgnoreEditor() {
  const { data } = useIgnoreList();
  const save = useSetIgnoreList();
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();

  if (!data) return null;
  const saved = data.join("\n");
  const text = draft ?? saved;
  const patterns = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const dirty = patterns.join("\n") !== saved;

  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{t("Ignore list")}</h2>
      <p className="card-intro">
        {tx("Written like a {gitignore} and applied to every folder, as if the file sat at its top. {a} or {b} match anywhere; {c} only at the top; {d} folders only; {e} any depth; {f} brings a file back; {g} starts a comment. A full path like {h} ignores just that file or folder. Case doesn't matter. Saving rescans all folders.", {
          gitignore: <code>.gitignore</code>,
          a: <code>node_modules</code>,
          b: <code>*.tmp</code>,
          c: <code>/build</code>,
          d: <code>logs/</code>,
          e: <code>**</code>,
          f: <code>!keep.tmp</code>,
          g: <code>#</code>,
          h: <code>~/Downloads/old/</code>,
        })}
      </p>
      <textarea
        id={id}
        className="input mono ignore-input"
        value={text}
        rows={Math.min(14, Math.max(6, patterns.length + 1))}
        spellCheck={false}
        onChange={(e) => {
          save.reset();
          setDraft(e.target.value);
        }}
        aria-labelledby={`${id}-h`}
      />
      {save.error && (
        <p className="form-error" role="alert">
          {save.error.message}
        </p>
      )}
      <div className="card-actions">
        <button
          className="btn"
          onClick={async () => setDraft((await api.ignoreDefaults()).join("\n"))}
        >
          {t("Use defaults")}</button>
        <span className="spacer" />
        {dirty && (
          <button className="btn" onClick={() => setDraft(null)}>
            {t("Discard")}</button>
        )}
        <button
          className="btn primary"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate(patterns, { onSuccess: () => setDraft(null) })}
        >
          {t("Save")}</button>
      </div>
    </section>
  );
}
