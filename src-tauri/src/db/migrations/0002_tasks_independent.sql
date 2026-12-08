-- Tasks are independent of workspaces: a workspace is only an optional label.
-- Deleting a workspace keeps its tasks and clears the label (SET NULL, was CASCADE).
-- Priority: 1 = Low, 2 = Medium (default), 3 = High.
-- SQLite cannot alter a foreign key, so the table is rebuilt.

CREATE TABLE tasks_new (
  id           INTEGER PRIMARY KEY,
  workspace_id INTEGER REFERENCES workspaces(id) ON DELETE SET NULL,
  title        TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  priority     INTEGER NOT NULL DEFAULT 2 CHECK (priority IN (1, 2, 3)),
  due          TEXT,
  notes        TEXT,
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO tasks_new (id, workspace_id, title, status, priority, due, notes, sort, created_at, updated_at)
SELECT id, workspace_id, title, status,
       CASE WHEN priority BETWEEN 1 AND 3 THEN priority ELSE 2 END,
       due, notes, sort, created_at, updated_at
FROM tasks;

DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;

CREATE INDEX tasks_by_column    ON tasks (status, sort);
CREATE INDEX tasks_by_workspace ON tasks (workspace_id);
