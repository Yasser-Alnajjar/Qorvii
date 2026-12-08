export type SectionId = "workspaces" | "files" | "scripts" | "tasks";

export const sections: { id: SectionId; label: string; phase: number }[] = [
  { id: "workspaces", label: "Workspaces", phase: 1 },
  { id: "files", label: "Files", phase: 1 },
  { id: "scripts", label: "Scripts", phase: 2 },
  { id: "tasks", label: "Tasks", phase: 2 },
];
