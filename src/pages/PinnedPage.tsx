import { usePins } from "../lib/files";
import { plural } from "../lib/format";
import { FilesView } from "../components/files/FilesView";
import { useFileMenu } from "../components/files/useFileMenu";
import { PinnedCards } from "../components/files/PinnedCards";

import { t } from "../i18n";
import { PageTitle } from "../components/PageTitle";
/** Pinned files from every workspace and folder. */
export function PinnedPage() {
  const pins = usePins();
  const menu = useFileMenu();
  const n = pins.data?.length ?? 0;

  return (
    <>
      <header className="page-header">
        <PageTitle>{t("Pinned")}</PageTitle>
        <p>{pins.data ? t("{files} you keep at hand", { files: plural(n, "file") }) : "…"}</p>
      </header>
      <div className="page-body fill">
        <PinnedCards files={pins.data ?? []} openMenu={menu.open} />
        <FilesView
          scope={{ pinned: true }}
          showWorkspace
          openMenu={menu.open}
          empty={t("Nothing pinned yet. Choose Pin from a file's ⋯ menu to keep it here.")}
        />
        {menu.node}
      </div>
    </>
  );
}
