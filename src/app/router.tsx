import { createMemoryRouter, Navigate } from "react-router";
import { Shell } from "../components/Shell";
import { WorkspacePage } from "../pages/WorkspacePage";
import { FolderPage } from "../pages/FolderPage";
import { AllFilesPage } from "../pages/AllFilesPage";
import { PinnedPage } from "../pages/PinnedPage";
import { HomePage } from "../pages/HomePage";
import { TasksPage } from "../pages/TasksPage";
import { NotesPage } from "../pages/NotesPage";
import { ScriptsPage } from "../pages/ScriptsPage";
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
        { index: true, element: <HomePage /> },
        { path: "tasks", element: <TasksPage /> },
        { path: "notes", element: <NotesPage /> },
        { path: "workspaces/:id/:tab?", element: <WorkspacePage /> },
        { path: "folders/:id/:tab?", element: <FolderPage /> },
        { path: "files", element: <AllFilesPage /> },
        { path: "pinned", element: <PinnedPage /> },
        { path: "scripts", element: <ScriptsPage /> },
        { path: "rules", element: <RulesPage /> },
        { path: "settings", element: <SettingsPage /> },
        { path: "settings/theme", element: <ThemePage /> },
        { path: "*", element: <Navigate to="/" replace /> },
      ],
    },
  ],
  { initialEntries: ["/"] },
);
