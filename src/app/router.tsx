import { createMemoryRouter, Navigate } from "react-router";
import { Shell } from "../components/Shell";
import { Placeholder } from "../pages/Placeholder";
import { WorkspacePage } from "../pages/WorkspacePage";
import { FolderPage } from "../pages/FolderPage";

// A desktop app has no address bar, so routes live in memory.
export const router = createMemoryRouter(
  [
    {
      path: "/",
      element: <Shell />,
      children: [
        { index: true, element: <Navigate to="/tasks" replace /> },
        {
          path: "search",
          element: <Placeholder title="Search" milestone="M4" description="Files, scripts and tasks in one place." />,
        },
        {
          path: "tasks",
          element: <Placeholder title="Tasks" milestone="M5" description="Todo, in progress and done, across workspaces." />,
        },
        { path: "workspaces/:id/:tab?", element: <WorkspacePage /> },
        { path: "folders/:id", element: <FolderPage /> },
        {
          path: "pinned",
          element: <Placeholder title="Pinned" milestone="M3" description="Files and scripts you keep at hand." />,
        },
        {
          path: "scripts",
          element: <Placeholder title="Script library" milestone="M6" description="Every script from your script folders." />,
        },
        { path: "*", element: <Navigate to="/tasks" replace /> },
      ],
    },
  ],
  { initialEntries: ["/tasks"] },
);
