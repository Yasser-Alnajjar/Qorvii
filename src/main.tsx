import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { Direction } from "radix-ui";

import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./styles/tailwind.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/controls.css";
import "./styles/workspace.css";
import "./styles/folders.css";
import "./styles/files.css";
import "./styles/search.css";
import "./styles/tasks.css";
import "./styles/notes.css";
import "./styles/scripts.css";
import "./styles/organize.css";
import "./styles/settings.css";
import "./styles/theme.css";
import "./styles/home.css";
import "./styles/tour.css";
import "./styles/motion.css";

import { initTheme } from "./app/theme";
import { queryClient } from "./app/queryClient";
import { router } from "./app/router";
import { startIndexEvents } from "./lib/indexer";
import { initNavHistory } from "./lib/navHistory";
import { getLang } from "./i18n";
import { startUpdateChecks } from "./lib/updater";
import { blockPageSelectAll } from "./lib/noSelectAll";

initTheme();
initNavHistory(router);
startIndexEvents(queryClient).catch((e) => console.error("Index events unavailable:", e));
startUpdateChecks();
blockPageSelectAll();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Direction.Provider dir={getLang() === "ar" ? "rtl" : "ltr"}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Direction.Provider>
  </React.StrictMode>,
);
