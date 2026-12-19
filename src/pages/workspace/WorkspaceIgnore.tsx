import { Link } from "react-router";
import type { Workspace } from "../../lib/api";
import { useSetWorkspaceIgnore } from "../../lib/queries";
import { IgnoreListForm } from "../../components/IgnoreEditor";
import { plural } from "../../lib/format";

import { t, tx } from "../../i18n";

/**
 * The workspace's own ignore list: applied inside every folder linked to it,
 * on top of the list in Settings. Saving rescans those folders.
 */
export function WorkspaceIgnore({ ws }: { ws: Workspace }) {
  const save = useSetWorkspaceIgnore();
  return (
    <>
      <IgnoreListForm
        title={t("Ignore in {name}", { name: ws.name })}
        saved={ws.ignore}
        pending={save.isPending}
        error={save.error}
        onEdit={save.reset}
        onSave={(patterns, done) => save.mutate({ id: ws.id, patterns }, { onSuccess: done })}
        intro={tx("Lines here apply only inside the {folders} linked to this workspace, as if a {gitignore} sat at the top of each, on top of the {global}. For example {a} skips design files, and {b} skips a drafts folder right inside each linked folder. Saving rescans those folders; ignored files leave the index, and nothing on disk changes.", {
          folders: plural(ws.folder_count, "folder"),
          gitignore: <code>.gitignore</code>,
          global: <Link to="/settings#ignore-list">{t("ignore list in Settings")}</Link>,
          a: <code>*.psd</code>,
          b: <code>/drafts/</code>,
        })}
      />
      {ws.folder_count === 0 && (
        <p className="muted small">{t("No folders are linked yet, so nothing is ignored until you link one.")}</p>
      )}
    </>
  );
}
