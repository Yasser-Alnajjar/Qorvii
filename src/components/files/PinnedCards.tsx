import type { FileRow } from "../../lib/api";
import { extBadge } from "../../lib/files";
import { REVEAL_LABEL, revealFile } from "../../lib/fileActions";

import { t } from "../../i18n";
/** The pinned row: a card per pinned file. Click shows it in Finder or Explorer; right-click for more. */
export function PinnedCards({
  files,
  openMenu,
}: {
  files: FileRow[];
  openMenu: (f: FileRow, x: number, y: number) => void;
}) {
  if (files.length === 0) return null;
  return (
    <div className="pin-grid" aria-label={t("Pinned files")}>
      {files.map((f) => {
        const gone = !!f.missing_since || !f.online;
        const parts = f.location.split(/[\\/]/).filter(Boolean);
        const folder = parts[parts.length - 1] ?? f.location;
        return (
          <button
            key={f.id}
            className={gone ? "pin-card missing" : "pin-card"}
            onClick={() => !gone && revealFile(f)}
            onContextMenu={(e) => {
              e.preventDefault();
              openMenu(f, e.clientX, e.clientY);
            }}
            title={gone ? t("{path} (can't be reached)", { path: f.path }) : t("{REVEAL_LABEL}: {path}", { REVEAL_LABEL, path: f.path })}
          >
            <span className="pin-ext mono">{extBadge(f)}</span>
            <span className="pin-text">
              <span className="pin-name">{f.name}</span>
              <span className="pin-hint">{gone ? t("Can't be reached") : folder}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
