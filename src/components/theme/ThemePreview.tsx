import { useMemo, type CSSProperties, type MouseEvent } from "react";
import { themeVars, type ColorKey, type Theme } from "../../app/themes";

type Props = {
  theme: Theme;
  /** The colour being hovered or focused in the editor: its parts are outlined. */
  highlight: ColorKey | null;
  /** Clicking a part of the preview picks the colour that paints it. */
  onPick: (key: ColorKey) => void;
};

const ROWS = [
  { title: "Ship the notes page", meta: "Today 17:00", pri: "High", state: "done" },
  { title: "Review the theme editor", meta: "Tomorrow", pri: "Medium", state: "progress" },
  { title: "Write the release notes", meta: "2 days late", pri: "Low", state: "late" },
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
      aria-label={`Preview of the ${theme.name} theme. Click a part to edit its colour.`}
    >
      <aside className="tp-side" data-role="side">
        <div className="tp-brand">
          <span className="tp-logo" data-role="accent" />
          <span data-role="ink">Qorvii</span>
        </div>
        <div className="tp-search" data-role="rule">
          <span data-role="muted">Search everything</span>
        </div>
        <div className="tp-nav" data-role="ink">
          Home
        </div>
        <div className="tp-nav tp-active" data-role="accent">
          Notes
        </div>
        <div className="tp-nav" data-role="ink">
          Tasks <span className="tp-count" data-role="chip">3</span>
        </div>
        <div className="tp-group" data-role="muted">
          Workspaces
        </div>
        <div className="tp-nav" data-role="ink">
          <span className="tp-dot" data-role="accent" /> Falcon
        </div>
      </aside>

      <main className="tp-main" data-role="bg">
        <div className="tp-head">
          <div>
            <div className="tp-h1" data-role="ink">
              Tasks
            </div>
            <div className="tp-sub" data-role="muted">
              One list of your own.
            </div>
          </div>
          <span className="tp-btn tp-primary" data-role="accent">
            New task
          </span>
        </div>

        <div className="tp-seg" data-role="chip">
          <span className="tp-seg-on" data-role="bg">
            All
          </span>
          <span data-role="muted">Open</span>
          <span data-role="muted">Done</span>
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
            <span data-role="ink">Cancel</span>
          </span>
          <span className="tp-btn tp-danger" data-role="danger">
            Delete
          </span>
          <span className="tp-input" data-role="rule">
            <span data-role="muted">Title…</span>
          </span>
        </div>

        <pre className="tp-code" data-role="chip">
          <span data-role="ink">const theme = </span>
          <span data-role="accent">"{theme.name}"</span>
        </pre>
      </main>
    </div>
  );
}
