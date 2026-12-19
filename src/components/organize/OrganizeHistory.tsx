import { plural } from "../../lib/format";
import { useBatches, useUndo } from "../../lib/organize";
import { formatRunTime } from "../../lib/scripts";
import { toast } from "../../lib/toast";

import { t } from "../../i18n";
/** Past Organize batches for a folder, each with Undo. */
export function OrganizeHistory({ rootId }: { rootId: number }) {
  const batches = useBatches(rootId);
  const undo = useUndo();

  if (batches.isError) return <p className="form-error">{batches.error.message}</p>;
  if (batches.isPending) return null;
  if (batches.data.length === 0) {
    return (
      <div className="empty-state">
        {t("Nothing organized here yet. Each time you apply a plan, it shows here and can be undone.")}</div>
    );
  }

  return (
    <ul className="batch-list" aria-label={t("Organize history")}>
      {batches.data.map((b) => {
        const partly = b.status === "applied" && b.undone > 0;
        return (
          <li key={b.id} className="batch">
            <div className="batch-text">
              <strong>
                {t("{file} organized · {created_at}", { file: plural(b.moved, "file"), created_at: formatRunTime(b.created_at) })}</strong>
              <span className="mono muted">{b.template}</span>
              {b.status === "undone" ? (
                <span className="muted">{t("Undone")}{" "} {b.undone_at ? formatRunTime(b.undone_at) : ""}</span>
              ) : partly ? (
                <span className="warn-text">
                  {t("{done} put back; {rest} changed since and stayed. Undo tries them again.", { done: b.undone, rest: b.moved - b.undone })}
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
                          ? t("Put back {files}", { files: plural(r.restored, "file") })
                          : t("Put back {files}; {left} changed since and stayed: {paths}", {
                              files: plural(r.restored, "file"),
                              left: r.skipped.length,
                              paths: r.skipped
                                .slice(0, 3)
                                .map((s) => s.path)
                                .join(", "),
                            }),
                        { error: !r.complete },
                      ),
                    onError: (e) => toast(e.message, { error: true }),
                  })
                }
              >
                {t("Undo")}</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
