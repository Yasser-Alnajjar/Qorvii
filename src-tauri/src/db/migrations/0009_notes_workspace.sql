-- A note can belong to a workspace, or to none (the default). Deleting a
-- workspace keeps its notes and clears the label, as it does for tasks.
ALTER TABLE notes ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE SET NULL;
CREATE INDEX notes_by_workspace ON notes (workspace_id);
