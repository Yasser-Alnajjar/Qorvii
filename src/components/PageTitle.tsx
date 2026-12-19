import type { ComponentProps } from "react";
import { BackIcon, ForwardIcon } from "./icons";
import { MOD } from "../lib/search";
import { goBack, goForward, useNavHistory } from "../lib/navHistory";

import { t } from "../i18n";

/** Back and forward through the pages you visited, like a browser. */
export function HistoryNav() {
  const { canBack, canForward } = useNavHistory();
  return (
    <div className="history-nav" role="group" aria-label={t("Page history")}>
      <button className="history-btn" onClick={goBack} disabled={!canBack} aria-label={t("Back")} title={t("Back ({MOD}[)", { MOD })}>
        <BackIcon size={16} />
      </button>
      <button
        className="history-btn"
        onClick={goForward}
        disabled={!canForward}
        aria-label={t("Forward")}
        title={t("Forward ({MOD}])", { MOD })}
      >
        <ForwardIcon size={16} />
      </button>
    </div>
  );
}

/** A page's heading, with back and forward in front of it. */
export function PageTitle(props: ComponentProps<"h1">) {
  return (
    <div className="page-title">
      <HistoryNav />
      <h1 {...props} />
    </div>
  );
}
