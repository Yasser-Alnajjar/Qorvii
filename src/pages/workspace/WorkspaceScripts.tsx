import { useState } from "react";
import { Link } from "react-router";
import type { Script, Workspace } from "../../lib/api";
import { useScripts } from "../../lib/scripts";
import { ScriptsView } from "../../components/scripts/ScriptsView";
import { CommandDialog } from "../../components/scripts/CommandDialog";

import { t, tx } from "../../i18n";
/** A workspace's Scripts tab: its scripts with their workspace Env. */
export function WorkspaceScripts({ ws }: { ws: Workspace }) {
  const scripts = useScripts(ws.id);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Script | "new" | null>(null);

  if (scripts.isError) return <div className="empty-state inset">{scripts.error.message}</div>;
  if (scripts.isPending) return null;

  return (
    <>
      {scripts.data.length === 0 ? (
        <div className="empty-state inset">
          {tx("No scripts in {name} yet. A script joins it with a {header} header, or by sitting in a folder linked to it. See every script in the {library}, or {save}.", {
            name: ws.name,
            header: <code>{`# @workspace: ${ws.name}`}</code>,
            library: <Link to="/scripts">{t("Script library")}</Link>,
            save: (
              <button className="link-button" onClick={() => setEditing("new")}>
                {t("save a command")}
              </button>
            ),
          })}
        </div>
      ) : (
        <ScriptsView
          scripts={scripts.data}
          selectedId={selected}
          onSelect={setSelected}
          onEditCommand={(s) => setEditing(s)}
        />
      )}
      {editing && (
        <CommandDialog
          command={editing === "new" ? undefined : editing}
          defaultWorkspace={ws.id}
          onClose={() => setEditing(null)}
          onSaved={(s) => setSelected(s.id)}
        />
      )}
    </>
  );
}
