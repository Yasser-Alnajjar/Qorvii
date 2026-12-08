import { usePins } from "../lib/files";
import { plural } from "../lib/format";
import { FilesView } from "../components/files/FilesView";
import { useFileMenu } from "../components/files/useFileMenu";
import { PinnedCards } from "../components/files/PinnedCards";

/** Pinned files from every workspace and folder. */
export function PinnedPage() {
  const pins = usePins();
  const menu = useFileMenu();
  const n = pins.data?.length ?? 0;

  return (
    <>
      <header className="page-header">
        <h1>Pinned</h1>
        <p>{pins.data ? `${plural(n, "file")} you keep at hand` : "…"}</p>
      </header>
      <div className="page-body fill">
        <PinnedCards files={pins.data ?? []} openMenu={menu.open} />
        <FilesView
          scope={{ pinned: true }}
          showWorkspace
          openMenu={menu.open}
          empty="Nothing pinned yet. Choose Pin from a file's ⋯ menu to keep it here."
        />
        {menu.node}
      </div>
    </>
  );
}
