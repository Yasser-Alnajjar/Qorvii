import { createMemoryRouter, Navigate } from "react-router";
import { Shell } from "../components/Shell";
import { WorkspacePage } from "../pages/WorkspacePage";
import { FolderPage } from "../pages/FolderPage";
import { CurrentWorkspace } from "../pages/CurrentWorkspace";
import { RulesPage } from "../pages/RulesPage";
import { ThemePage } from "../pages/ThemePage";
import { SettingsPage } from "../pages/SettingsPage";

// A desktop app has no address bar, so routes live in memory.
export const router = createMemoryRouter(
  [
    {
      path: "/",
      element: <Shell />,
      children: [
        // Everything lives in a workspace, so the old global pages open the
        // same section of the workspace being shown.
        { index: true, element: <CurrentWorkspace /> },
        { path: "tasks", element: <CurrentWorkspace tab="tasks" /> },
        { path: "notes", element: <CurrentWorkspace tab="notes" /> },
        { path: "files", element: <CurrentWorkspace tab="files" /> },
        { path: "scripts", element: <CurrentWorkspace tab="scripts" /> },
        { path: "organize", element: <CurrentWorkspace tab="organize" /> },
        { path: "pinned", element: <CurrentWorkspace tab="files" /> },
        { path: "workspaces/:id/:tab?", element: <WorkspacePage /> },
        { path: "folders/:id/:tab?", element: <FolderPage /> },
        { path: "rules", element: <RulesPage /> },
        { path: "settings", element: <SettingsPage /> },
        { path: "settings/theme", element: <ThemePage /> },
        { path: "*", element: <Navigate to="/" replace /> },
      ],
    },
  ],
  { initialEntries: ["/"] },
);
