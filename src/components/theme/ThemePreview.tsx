import { useMemo, type CSSProperties, type MouseEvent } from "react";
import { themeVars, type ColorKey, type Theme } from "../../app/themes";

import { t } from "../../i18n";
type Props = {
  theme: Theme;
  /** The colour being hovered or focused in the editor: its parts are outlined. */
  highlight: ColorKey | null;
  /** Clicking a part of the preview picks the colour that paints it. */
  onPick: (key: ColorKey) => void;
};

const ROWS = [
  { title: t("Ship the notes page"), meta: t("Today 17:00"), pri: t("High"), state: "done" },
  { title: t("Review the theme editor"), meta: t("Tomorrow"), pri: t("Medium"), state: "progress" },
  { title: t("Write the release notes"), meta: t("2 days late"), pri: t("Low"), state: "late" },
] as const;

/** A small copy of the app painted with the theme being edited. Every part
 * says which colour it uses (`data-role`), so hovering a colour shows what
 * it changes and clicking a part shows which colour to change. */
export function ThemePreview({ theme, highlight, onPick }: Props) {
  const style = useMemo(() => {
    const { "color-scheme": colorScheme, ...vars } = themeVars(theme);
    return { ...vars, colorScheme } as CSSProperties;
  }, [theme]);

  function click(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-role]");
    if (el) onPick(el.dataset.role as ColorKey);
  }

  return (
    <div
      className="tp"
      style={style}
      data-hl={highlight ?? undefined}
      onClick={click}
      role="img"
      aria-label={t("Preview of the {name} theme. Click a part to edit its colour.", { name: theme.name })}
    >
      <aside className="tp-side" data-role="side">
        <div className="tp-brand">
          <span className="tp-logo" data-role="accent" />
          <span data-role="ink">{t("Qorvii")}</span>
        </div>
        <div className="tp-search" data-role="rule">
          <span data-role="muted">{t("Search everything")}</span>
        </div>
        <div className="tp-nav" data-role="ink">
          {t("Home")}</div>
        <div className="tp-nav tp-active" data-role="accent">
          {t("Notes")}</div>
        <div className="tp-nav" data-role="ink">
          {t("Tasks")}{" "}<span className="tp-count" data-role="chip">3</span>
        </div>
        <div className="tp-group" data-role="muted">
          {t("Workspaces")}</div>
        <div className="tp-nav" data-role="ink">
          <span className="tp-dot" data-role="accent" /> {" "}{t("Falcon")}</div>
      </aside>

      <main className="tp-main" data-role="bg">
        <div className="tp-head">
          <div>
            <div className="tp-h1" data-role="ink">
              {t("Tasks")}</div>
            <div className="tp-sub" data-role="muted">
              {t("One list of your own.")}</div>
          </div>
          <span className="tp-btn tp-primary" data-role="accent">
            {t("New task")}</span>
        </div>

        <div className="tp-seg" data-role="chip">
          <span className="tp-seg-on" data-role="bg">
            {t("All")}</span>
          <span data-role="muted">{t("Open")}</span>
          <span data-role="muted">{t("Done")}</span>
        </div>

        <div className="tp-list" data-role="rule">
          {ROWS.map((r) => (
            <div className="tp-row" key={r.title} data-role="rule">
              <span className={`tp-circle ${r.state}`} data-role={r.state === "late" ? "warn" : "accent"} />
              <span className="tp-row-text">
                <span data-role="ink">{r.title}</span>
                <span className={r.state === "late" ? "tp-late" : undefined} data-role={r.state === "late" ? "warn" : "muted"}>
                  {r.meta}
                </span>
              </span>
              <span className={`tp-pri ${r.pri}`} data-role={r.pri === "High" ? "danger" : "chip"}>
                {r.pri}
              </span>
            </div>
          ))}
        </div>

        <div className="tp-actions">
          <span className="tp-btn tp-outline" data-role="rule">
            <span data-role="ink">{t("Cancel")}</span>
          </span>
          <span className="tp-btn tp-danger" data-role="danger">
            {t("Delete")}</span>
          <span className="tp-input" data-role="rule">
            <span data-role="muted">{t("Title…")}</span>
          </span>
        </div>

        <pre className="tp-code" data-role="chip">
          <span data-role="ink">{t("const theme =")}</span>
          <span data-role="accent">"{theme.name}"</span>
        </pre>
      </main>
    </div>
  );
}
