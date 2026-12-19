import { useFacets } from "../lib/files";
import { plural } from "../lib/format";
import { FilesView } from "../components/files/FilesView";
import { useFileMenu } from "../components/files/useFileMenu";

import { t } from "../i18n";
/** Every file Qorvii tracks, whatever workspace or folder it's in. */
export function AllFilesPage() {
  const menu = useFileMenu();
  const facets = useFacets({});
  return (
    <>
      <header className="page-header">
        <h1>{t("All Workspaces")}</h1>
        <p>{facets.data ? t("{files} across every workspace and folder", { files: plural(facets.data.total, "file") }) : "…"}</p>
      </header>
      <div className="page-body fill">
        <FilesView
          scope={{}}
          showWorkspace
          openMenu={menu.open}
          empty={t("No files yet. Add a folder from the sidebar and its files show up here.")}
        />
        {menu.node}
      </div>
    </>
  );
}
