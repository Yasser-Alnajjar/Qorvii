import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";

import { t } from "../../i18n";
type Mode = "edit" | "split" | "preview";
const MODES: { id: Mode; label: string }[] = [
  { id: "edit", label: t("Edit") },
  { id: "split", label: t("Split") },
  { id: "preview", label: t("Preview") },
];

/** A Markdown source box beside its rendered preview. */
export function MarkdownEditor({ initial, onChange }: { initial: string; onChange: (body: string) => void }) {
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<Mode>(initial ? "preview" : "split");

  return (
    <div className="md-editor">
      <div className="md-toolbar">
        <div className="segmented" role="tablist" aria-label={t("View")}>
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? "active" : undefined}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="muted small">
          {text.trim() ? text.trim().split(/\s+/).length.toLocaleString() : 0} {" "}{t("words")}</span>
      </div>
      <div className={`md-panes ${mode}`}>
        {mode !== "preview" && (
          <textarea
            className="md-source"
            value={text}
            spellCheck={false}
            placeholder={t("Write Markdown here: # heading, **bold**, - list, `code`, tables, [ ] tasks")}
            aria-label={t("Markdown")}
            onChange={(e) => {
              setText(e.target.value);
              onChange(e.target.value);
            }}
          />
        )}
        {mode !== "edit" && (
          <article className="md-preview">
            {text.trim() ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a: ({ href, children }) => (
                    <a
                      href={href}
                      onClick={(e) => {
                        // The window must not navigate away from the app.
                        e.preventDefault();
                        if (href && /^(https?:|mailto:)/i.test(href)) void openUrl(href);
                      }}
                    >
                      {children}
                    </a>
                  ),
                }}
              >
                {text}
              </ReactMarkdown>
            ) : (
              <p className="muted">{t("Nothing to preview yet.")}</p>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
