import { isMac } from "../../lib/search";
import { Modal } from "../Modal";

const MOD = isMac ? "⌘" : "Ctrl";
const SHIFT = isMac ? "⇧" : "Shift";
const ALT = isMac ? "⌥" : "Alt";

type Row = [label: string, keys: string];

const SECTIONS: { title: string; rows: Row[] }[] = [
  {
    title: "Tools",
    rows: [
      ["Select", "V or 1"],
      ["Rectangle", "R or 2"],
      ["Diamond", "D or 3"],
      ["Ellipse", "O or 4"],
      ["Arrow", "A or 5"],
      ["Line", "L or 6"],
      ["Draw", "P or 7"],
      ["Text", "T or 8"],
      ["Insert image", "9"],
      ["Eraser", "E or 0"],
      ["Hand (pan)", "H"],
      ["Keep the tool after drawing", "Q"],
    ],
  },
  {
    title: "Edit",
    rows: [
      ["Undo", `${MOD} Z`],
      ["Redo", `${MOD} ${SHIFT} Z`],
      ["Select all", `${MOD} A`],
      ["Copy / Paste", `${MOD} C / ${MOD} V`],
      ["Duplicate", `${MOD} D or ${ALT} drag`],
      ["Delete", "Delete"],
      ["Group / Ungroup", `${MOD} G / ${MOD} ${SHIFT} G`],
      ["Add text to a shape", "Enter, or double-click it"],
      ["Keep a line straight or a shape square", `Hold ${SHIFT}`],
      ["Draw from the centre", `Hold ${ALT}`],
    ],
  },
  {
    title: "View",
    rows: [
      ["Move the canvas", "Space + drag, or the mouse wheel"],
      ["Zoom", `${MOD} + wheel, or ${MOD} + / ${MOD} −`],
      ["Zoom to fit everything", `${SHIFT} 1`],
      ["Export as an image", `${MOD} ${SHIFT} E`],
      ["This help", "?"],
    ],
  },
];

/** The whiteboard's shortcuts. Excalidraw's own Help is a list of links to its websites. */
export function DiagramHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Whiteboard shortcuts" onClose={onClose} className="diagram-help">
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
          Close
        </button>
      </div>
    </Modal>
  );
}
