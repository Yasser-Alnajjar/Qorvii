import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../lib/api";
import { useIgnoreList, useSetIgnoreList } from "../lib/queries";
import { plural } from "../lib/format";

import { t, tx } from "../i18n";
const IGNORE_ANCHOR = "ignore-list";

/**
 * The ignore list is one for every folder, so it is edited in one place,
 * Settings. A folder's Index tab shows this instead: what it is, and the way there.
 */
export function IgnoreSummary() {
  const { data } = useIgnoreList();
  if (!data) return null;
  const n = data.filter((l) => l.trim() && !l.trim().startsWith("#")).length;
  return (
    <section className="card">
      <h2>{t("Ignore list")}</h2>
      <p className="card-intro">
        {t("One list for every folder: {patterns}. Saving it rescans all folders.", { patterns: plural(n, "pattern") })}
      </p>
      <Link className="btn" to={`/settings#${IGNORE_ANCHOR}`}>
        {t("Edit in Settings")}
      </Link>
    </section>
  );
}

/** The ignore list shared by every folder. Saving rescans them all. */
export function IgnoreEditor() {
  const { data } = useIgnoreList();
  const save = useSetIgnoreList();
  const ref = useRef<HTMLElement>(null);
  const { hash } = useLocation();

  // Settings#ignore-list, from a folder's Index tab, scrolls here.
  useEffect(() => {
    if (data && hash === `#${IGNORE_ANCHOR}`) ref.current?.scrollIntoView({ block: "start" });
  }, [data, hash]);

  if (!data) return null;
  return (
    <IgnoreListForm
      sectionId={IGNORE_ANCHOR}
      sectionRef={ref}
      title={t("Ignore list")}
      saved={data}
      pending={save.isPending}
      error={save.error}
      onEdit={save.reset}
      onSave={(patterns, done) => save.mutate(patterns, { onSuccess: done })}
      defaults={async () => api.ignoreDefaults()}
      intro={tx("Written like a {gitignore} and applied to every folder, as if the file sat at its top. {a} or {b} match anywhere; {c} only at the top; {d} folders only; {e} any depth; {f} brings a file back; {g} starts a comment. A full path like {h} ignores just that file or folder. Case doesn't matter. Saving rescans all folders.", {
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
    />
  );
}

/**
 * A textarea for ignore lines with Save and Discard: the global list in
 * Settings and a workspace's own list both use it.
 */
export function IgnoreListForm({
  title,
  intro,
  saved: savedLines,
  pending,
  error,
  onEdit,
  onSave,
  defaults,
  sectionId,
  sectionRef,
}: {
  title: string;
  intro: React.ReactNode;
  saved: string[];
  pending: boolean;
  error: Error | null;
  onEdit: () => void;
  /** Saves; calls `done` once saved, which drops the draft. */
  onSave: (patterns: string[], done: () => void) => void;
  /** Offers "Use defaults" when given. */
  defaults?: () => Promise<string[]>;
  sectionId?: string;
  sectionRef?: React.Ref<HTMLElement>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const saved = savedLines.join("\n");
  const text = draft ?? saved;
  const patterns = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const dirty = patterns.join("\n") !== saved;

  return (
    <section className="card" aria-labelledby={`${id}-h`} id={sectionId} ref={sectionRef}>
      <h2 id={`${id}-h`}>{title}</h2>
      <p className="card-intro">{intro}</p>
      <textarea
        id={id}
        className="input mono ignore-input"
        value={text}
        rows={Math.min(14, Math.max(6, patterns.length + 1))}
        spellCheck={false}
        onChange={(e) => {
          onEdit();
          setDraft(e.target.value);
        }}
        aria-labelledby={`${id}-h`}
      />
      {error && (
        <p className="form-error" role="alert">
          {error.message}
        </p>
      )}
      <div className="card-actions">
        {defaults && (
          <button className="btn" onClick={async () => setDraft((await defaults()).join("\n"))}>
            {t("Use defaults")}</button>
        )}
        <span className="spacer" />
        {dirty && (
          <button className="btn" onClick={() => setDraft(null)}>
            {t("Discard")}</button>
        )}
        <button
          className="btn primary"
          disabled={!dirty || pending}
          onClick={() => onSave(patterns, () => setDraft(null))}
        >
          {t("Save")}</button>
      </div>
    </section>
  );
}
