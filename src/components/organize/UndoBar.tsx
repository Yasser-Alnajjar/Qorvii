import { useLastBatch, setLastBatch } from "../../lib/lastBatch";
import { plural } from "../../lib/format";
import { useUndoBatches } from "../../lib/organize";
import { XIcon } from "../icons";

import { t } from "../../i18n";
/** Stays at the foot of the window after an Organize, until it's undone or dismissed. */
export function UndoBar() {
  const last = useLastBatch();
  const undo = useUndoBatches();
  if (!last) return null;

  return (
    <div className="undo-bar" role="status">
      <span>{t("{file} organized · every change is logged", { file: plural(last.done, "file") })}</span>
      <button
        className="btn"
        onClick={() => void undo.run(last.batches).then((ok) => ok && setLastBatch(null))}
        disabled={undo.pending}
      >
        {undo.pending ? t("Undoing…") : t("Undo")}
      </button>
      <button className="icon-button" aria-label={t("Dismiss")} title={t("Dismiss")} onClick={() => setLastBatch(null)} disabled={undo.pending}>
        <XIcon size={14} />
      </button>
    </div>
  );
}
