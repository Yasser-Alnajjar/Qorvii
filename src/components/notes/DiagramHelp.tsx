import { isMac } from "../../lib/search";
import { Modal } from "../Modal";

import { t } from "../../i18n";
const MOD = isMac ? "⌘" : "Ctrl";
const SHIFT = isMac ? "⇧" : "Shift";
const ALT = isMac ? "⌥" : "Alt";

type Row = [label: string, keys: string];

const SECTIONS: { title: string; rows: Row[] }[] = [
  {
    title: t("Tools"),
    rows: [
      [t("Select"), t("V or 1")],
      [t("Rectangle"), t("R or 2")],
      [t("Diamond"), t("D or 3")],
      [t("Ellipse"), t("O or 4")],
      [t("Arrow"), t("A or 5")],
      [t("Line"), t("L or 6")],
      [t("Draw"), t("P or 7")],
      [t("Text"), t("T or 8")],
      [t("Insert image"), "9"],
      [t("Eraser"), t("E or 0")],
      [t("Hand (pan)"), "H"],
      [t("Keep the tool after drawing"), "Q"],
    ],
  },
  {
    title: t("Edit"),
    rows: [
      [t("Undo"), `${MOD} Z`],
      [t("Redo"), `${MOD} ${SHIFT} Z`],
      [t("Select all"), `${MOD} A`],
      [t("Copy / Paste"), `${MOD} C / ${MOD} V`],
      [t("Duplicate"), `${MOD} D or ${ALT} drag`],
      [t("Delete"), t("Delete")],
      [t("Group / Ungroup"), `${MOD} G / ${MOD} ${SHIFT} G`],
      [t("Add text to a shape"), t("Enter, or double-click it")],
      [t("Keep a line straight or a shape square"), t("Hold {SHIFT}", { SHIFT })],
      [t("Draw from the centre"), t("Hold {ALT}", { ALT })],
    ],
  },
  {
    title: t("View"),
    rows: [
      [t("Move the canvas"), t("Space + drag, or the mouse wheel")],
      [t("Zoom"), `${MOD} + wheel, or ${MOD} + / ${MOD} −`],
      [t("Zoom to fit everything"), `${SHIFT} 1`],
      [t("Export as an image"), `${MOD} ${SHIFT} E`],
      [t("This help"), "?"],
    ],
  },
];

/** The whiteboard's shortcuts. Excalidraw's own Help is a list of links to its websites. */
export function DiagramHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("Whiteboard shortcuts")} onClose={onClose} className="diagram-help">
      <div className="help-grid">
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h3>{s.title}</h3>
            <dl>
              {s.rows.map(([label, keys]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <kbd>{keys}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose} data-autofocus>
          {t("Close")}</button>
      </div>
    </Modal>
  );
}
