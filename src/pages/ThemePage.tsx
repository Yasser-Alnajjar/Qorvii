import { useRef, useState } from "react";
import { Link } from "react-router";
import {
  activeTheme,
  allThemes,
  deleteTheme,
  duplicateTheme,
  selectTheme,
  updateTheme,
  useThemes,
} from "../app/theme";
import { COLOR_ROLES, contrast, type Base, type ColorKey, type Theme } from "../app/themes";
import { ThemePreview } from "../components/theme/ThemePreview";
import { ThemeColorRow } from "../components/theme/ThemeColorRow";
import { Modal } from "../components/Modal";
import { PlusIcon, TrashIcon } from "../components/icons";

import { t } from "../i18n";
import { PageTitle } from "../components/PageTitle";
const BASES: { value: Base; label: string }[] = [
  { value: "light", label: t("Light") },
  { value: "dark", label: t("Dark") },
];

const GROUPS: { title: string; test: (t: Theme) => boolean; last?: boolean }[] = [
  { title: "Qorvii", test: (t) => t.id === "light" || t.id === "dark" },
  { title: t("Light themes"), test: (t) => !!t.builtin && t.base === "light" && t.id !== "light" },
  { title: t("Dark themes"), test: (t) => !!t.builtin && t.base === "dark" && t.id !== "dark" },
  { title: t("Yours"), test: (t) => !t.builtin, last: true },
];

/** Settings → Theme: pick a theme, or edit one with a live preview beside it. */
export function ThemePage() {
  const state = useThemes();
  const themes = allThemes(state);
  const inUse = activeTheme(state);
  // The theme in the editor. Choosing a theme uses it too, so they agree
  // unless the one being edited was deleted or the mode moved away from it.
  const [editingId, setEditingId] = useState<string | null>(null);
  const theme = themes.find((t) => t.id === editingId) ?? inUse;
  const [hover, setHover] = useState<ColorKey | null>(null);
  const [picked, setPicked] = useState<ColorKey>("accent");
  const [deleting, setDeleting] = useState(false);
  const rows = useRef<Partial<Record<ColorKey, HTMLDivElement | null>>>({});

  function choose(id: string) {
    setEditingId(id);
    selectTheme(id);
  }

  function duplicate() {
    const id = duplicateTheme(theme.id);
    if (id) setEditingId(id);
  }

  function pick(key: ColorKey) {
    setPicked(key);
    rows.current[key]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const locked = !!theme.builtin;
  const checks: { label: string; ratio: number; min: number }[] = [
    { label: t("Text on background"), ratio: contrast(theme.colors.ink, theme.colors.bg), min: 4.5 },
    { label: t("Secondary text on background"), ratio: contrast(theme.colors.muted, theme.colors.bg), min: 4.5 },
    { label: t("Accent on background"), ratio: contrast(theme.colors.accent, theme.colors.bg), min: 3 },
  ];

  return (
    <>
      <header className="page-header">
        <Link className="back-link" to="/settings">
          {t("← Settings")}</Link>
        <PageTitle>{t("Theme")}</PageTitle>
        <p>{t("Pick a look, or make your own. Changes apply to the whole app as you make them.")}</p>
      </header>

      <div className="page-body theme-body">
        <section aria-label={t("Themes")} className="theme-groups">
          {GROUPS.map((g) => {
            const list = themes.filter(g.test);
            if (list.length === 0 && !g.last) return null;
            return (
              <div key={g.title}>
                <h2 className="theme-group-title">{g.title}</h2>
                <div className="theme-gallery" role="radiogroup" aria-label={g.title}>
                  {list.map((t) => (
                    <ThemeCard key={t.id} theme={t} selected={t.id === theme.id} inUse={t.id === inUse.id} onChoose={choose} />
                  ))}
                  {g.last && (
                    <button className="theme-card new" onClick={duplicate} title={t("Start from {name}", { name: theme.name })}>
                      <PlusIcon size={18} />
                      <strong>{t("New theme")}</strong>
                      <span>{t("Copy of {name}", { name: theme.name })}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <div className="theme-editor">
          <div className="theme-preview-col">
            <ThemePreview theme={theme} highlight={hover ?? picked} onPick={pick} />
            <p className="muted small">
              {t("Hover a colour to see where it is used. Click a part of the preview to jump to its colour.")}</p>
          </div>

          <section className="card theme-controls" aria-label={t("Edit {name}", { name: theme.name })}>
            {locked ? (
              <div className="theme-lock">
                <div>
                  <h2>{theme.name}</h2>
                  <p className="card-intro">{t("A built-in theme can’t be changed. Copy it to make it yours.")}</p>
                </div>
                <button className="btn primary" onClick={duplicate}>
                  {t("Copy and edit")}</button>
              </div>
            ) : (
              <div className="theme-name-row">
                <input
                  className="input"
                  value={theme.name}
                  maxLength={40}
                  aria-label={t("Theme name")}
                  onChange={(e) => updateTheme(theme.id, { name: e.target.value })}
                  onBlur={(e) => !e.target.value.trim() && updateTheme(theme.id, { name: t("Untitled theme") })}
                />
                <div className="segmented" role="radiogroup" aria-label={t("Light or dark")}>
                  {BASES.map((b) => (
                    <button
                      key={b.value}
                      role="radio"
                      aria-checked={theme.base === b.value}
                      className={theme.base === b.value ? "active" : undefined}
                      onClick={() => updateTheme(theme.id, { base: b.value })}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <button className="btn" onClick={() => setDeleting(true)} aria-label={t("Delete theme")} title={t("Delete theme")}>
                  <TrashIcon size={14} />
                </button>
              </div>
            )}

            <div className="color-list">
              {COLOR_ROLES.map((r) => (
                <div key={r.key} ref={(el) => void (rows.current[r.key] = el)}>
                  <ThemeColorRow
                    colorKey={r.key}
                    label={r.label}
                    hint={r.hint}
                    value={theme.colors[r.key]}
                    disabled={locked}
                    selected={picked === r.key}
                    onChange={(hex) => updateTheme(theme.id, { colors: { [r.key]: hex } })}
                    onHover={setHover}
                    onSelect={setPicked}
                  />
                </div>
              ))}
            </div>

            <ul className="contrast-list" aria-label={t("Readability")}>
              {checks.map((c) => (
                <li key={c.label} className={c.ratio >= c.min ? "ok" : "low"}>
                  <span>{c.label}</span>
                  <strong>{c.ratio.toFixed(1)} : 1</strong>
                  <em>{c.ratio >= c.min ? t("Readable") : t("Hard to read")}</em>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {deleting && (
        <Modal title={t("Delete “{name}”?", { name: theme.name })} onClose={() => setDeleting(false)}>
          <p className="muted" style={{ margin: 0 }}>
            {t("The app goes back to the default {base} theme.", { base: theme.base })}</p>
          <div className="dialog-actions">
            <button className="btn" onClick={() => setDeleting(false)}>
              {t("Cancel")}</button>
            <button
              className="btn danger"
              onClick={() => {
                deleteTheme(theme.id);
                setEditingId(null);
                setDeleting(false);
              }}
            >
              {t("Delete")}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function ThemeCard({
  theme,
  selected,
  inUse,
  onChoose,
}: {
  theme: Theme;
  selected: boolean;
  inUse: boolean;
  onChoose: (id: string) => void;
}) {
  const c = theme.colors;
  return (
    <button
      role="radio"
      aria-checked={selected}
      className={selected ? "theme-card selected" : "theme-card"}
      onClick={() => onChoose(theme.id)}
    >
      <span className="theme-card-art" style={{ background: c.bg, borderColor: c.rule }}>
        <span style={{ background: c.side }} />
        <span className="art-lines">
          <i style={{ background: c.ink }} />
          <i style={{ background: c.muted }} />
          <b style={{ background: c.accent }} />
        </span>
      </span>
      <strong>{theme.name}</strong>
      <span>
        {inUse ? t("In use") : theme.builtin ? (theme.origin ?? (theme.base === "dark" ? t("Dark") : t("Light"))) : theme.base === "dark" ? t("Dark") : t("Light")}
      </span>
    </button>
  );
}
