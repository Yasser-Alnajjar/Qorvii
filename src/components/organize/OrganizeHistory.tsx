import { plural } from "../../lib/format";
import { useBatches, useUndo } from "../../lib/organize";
import { formatRunTime } from "../../lib/scripts";
import { toast } from "../../lib/toast";

/** Past Organize batches for a folder, each with Undo. */
export function OrganizeHistory({ rootId }: { rootId: number }) {
  const batches = useBatches(rootId);
  const undo = useUndo();

  if (batches.isError) return <p className="form-error">{batches.error.message}</p>;
  if (batches.isPending) return null;
  if (batches.data.length === 0) {
    return (
      <div className="empty-state">
        Nothing organized here yet. Each time you apply a plan, it shows here and can be undone.
      </div>
    );
  }

  return (
    <ul className="batch-list" aria-label="Organize history">
      {batches.data.map((b) => {
        const partly = b.status === "applied" && b.undone > 0;
        return (
          <li key={b.id} className="batch">
            <div className="batch-text">
              <strong>
                {plural(b.moved, "file")} organized · {formatRunTime(b.created_at)}
              </strong>
              <span className="mono muted">{b.template}</span>
              {b.status === "undone" ? (
                <span className="muted">Undone {b.undone_at ? formatRunTime(b.undone_at) : ""}</span>
              ) : partly ? (
                <span className="warn-text">
                  {b.undone} put back; {b.moved - b.undone} changed since and stayed. Undo tries them again.
                </span>
              ) : null}
            </div>
            {b.status === "applied" && (
              <button
                className="btn"
                disabled={undo.isPending}
                onClick={() =>
                  undo.mutate(b.id, {
                    onSuccess: (r) =>
                      toast(
                        r.complete
                          ? `Put back ${plural(r.restored, "file")}`
                          : `Put back ${plural(r.restored, "file")}; ${r.skipped.length} changed since and stayed: ${r.skipped
                              .slice(0, 3)
                              .map((s) => s.path)
                              .join(", ")}`,
                        { error: !r.complete },
                      ),
                    onError: (e) => toast(e.message, { error: true }),
                  })
                }
              >
                Undo
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
