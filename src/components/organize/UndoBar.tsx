import { useLastBatch, setLastBatch } from "../../lib/lastBatch";
import { plural } from "../../lib/format";
import { useUndoBatches } from "../../lib/organize";
import { XIcon } from "../icons";

/** Stays at the foot of the window after an Organize, until it's undone or dismissed. */
export function UndoBar() {
  const last = useLastBatch();
  const undo = useUndoBatches();
  if (!last) return null;

  return (
    <div className="undo-bar" role="status">
      <span>{plural(last.done, "file")} organized · every change is logged</span>
      <button
        className="btn"
        onClick={() => void undo.run(last.batches).then((ok) => ok && setLastBatch(null))}
        disabled={undo.pending}
      >
        {undo.pending ? "Undoing…" : "Undo"}
      </button>
      <button className="icon-button" aria-label="Dismiss" title="Dismiss" onClick={() => setLastBatch(null)} disabled={undo.pending}>
        <XIcon size={14} />
      </button>
    </div>
  );
}
