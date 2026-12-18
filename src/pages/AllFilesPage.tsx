import { useFacets } from "../lib/files";
import { plural } from "../lib/format";
import { FilesView } from "../components/files/FilesView";
import { useFileMenu } from "../components/files/useFileMenu";

/** Every file Qorvii tracks, whatever workspace or folder it's in. */
export function AllFilesPage() {
  const menu = useFileMenu();
  const facets = useFacets({});
  return (
    <>
      <header className="page-header">
        <h1>All Workspaces</h1>
        <p>{facets.data ? `${plural(facets.data.total, "file")} across every workspace and folder` : "…"}</p>
      </header>
      <div className="page-body fill">
        <FilesView
          scope={{}}
          showWorkspace
          openMenu={menu.open}
          empty="No files yet. Add a folder from the sidebar and its files show up here."
        />
        {menu.node}
      </div>
    </>
  );
}
