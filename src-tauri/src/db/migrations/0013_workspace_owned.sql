-- Everything lives in a workspace. Tasks and notes must have one, and go
-- with it when it is deleted (CASCADE, was SET NULL). Every added folder is
-- linked to at least one workspace.
--
-- What has no workspace today moves to one named "General", made here only
-- if something needs it (and reused if a workspace by that name exists).

INSERT INTO workspaces (name, color)
SELECT 'General', '#64748b'
WHERE NOT EXISTS (SELECT 1 FROM workspaces WHERE name = 'General' COLLATE NOCASE)
  AND (EXISTS (SELECT 1 FROM tasks WHERE workspace_id IS NULL)
    OR EXISTS (SELECT 1 FROM notes WHERE workspace_id IS NULL)
    OR EXISTS (SELECT 1 FROM scripts WHERE workspace_id IS NULL)
    OR EXISTS (SELECT 1 FROM files WHERE workspace_id IS NULL)
    OR EXISTS (SELECT 1 FROM roots r WHERE NOT EXISTS
                 (SELECT 1 FROM workspace_folders wf WHERE wf.root_id = r.id)));

-- Folders: a root with no link at its top is linked there to General when it
-- has files no link holds (or no link at all), then those files follow the
-- deepest link they are in.
INSERT INTO workspace_folders (workspace_id, root_id, rel_dir)
SELECT (SELECT id FROM workspaces WHERE name = 'General' COLLATE NOCASE), r.id, ''
  FROM roots r
 WHERE NOT EXISTS (SELECT 1 FROM workspace_folders wf WHERE wf.root_id = r.id AND wf.rel_dir = '')
   AND (NOT EXISTS (SELECT 1 FROM workspace_folders wf WHERE wf.root_id = r.id)
        OR EXISTS (SELECT 1 FROM files f WHERE f.root_id = r.id AND f.workspace_id IS NULL));

UPDATE files AS f SET workspace_id = (
  SELECT wf.workspace_id FROM workspace_folders wf
   WHERE wf.root_id = f.root_id
     AND (wf.rel_dir = '' OR substr(f.rel_path, 1, length(wf.rel_dir) + 1) = wf.rel_dir || '/')
   ORDER BY length(wf.rel_dir) DESC LIMIT 1)
 WHERE f.workspace_id IS NULL;

-- Scripts: a script file without @workspace takes its file's workspace;
-- anything left (one-line commands) goes to General.
UPDATE scripts SET workspace_id = (SELECT f.workspace_id FROM files f WHERE f.id = scripts.file_id)
 WHERE workspace_id IS NULL AND file_id IS NOT NULL;
UPDATE scripts SET workspace_id = (SELECT id FROM workspaces WHERE name = 'General' COLLATE NOCASE)
 WHERE workspace_id IS NULL;

UPDATE tasks SET workspace_id = (SELECT id FROM workspaces WHERE name = 'General' COLLATE NOCASE)
 WHERE workspace_id IS NULL;
UPDATE notes SET workspace_id = (SELECT id FROM workspaces WHERE name = 'General' COLLATE NOCASE)
 WHERE workspace_id IS NULL;

-- SQLite cannot change a column's constraints, so tasks and notes are
-- rebuilt, with their indexes and sync triggers. Rows keep their ids, uids
-- and change times, so sync sees no change.

CREATE TABLE tasks_new (
  id           INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  priority     INTEGER NOT NULL DEFAULT 2 CHECK (priority IN (1, 2, 3)),
  due          TEXT,
  notes        TEXT,
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  due_time     TEXT,
  uid          TEXT,
  changed_at   TEXT
);
INSERT INTO tasks_new (id, workspace_id, title, status, priority, due, notes, sort,
                       created_at, updated_at, due_time, uid, changed_at)
SELECT id, workspace_id, title, status, priority, due, notes, sort,
       created_at, updated_at, due_time, uid, changed_at
  FROM tasks;
DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;
CREATE INDEX tasks_by_column    ON tasks (status, sort);
CREATE INDEX tasks_by_workspace ON tasks (workspace_id);
CREATE UNIQUE INDEX tasks_by_uid ON tasks (uid);

CREATE TABLE notes_new (
  id           INTEGER PRIMARY KEY,
  title        TEXT    NOT NULL,
  kind         TEXT    NOT NULL CHECK (kind IN ('markdown', 'diagram')),
  body         TEXT    NOT NULL DEFAULT '',
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  uid          TEXT,
  changed_at   TEXT
);
INSERT INTO notes_new (id, title, kind, body, created_at, updated_at, workspace_id, uid, changed_at)
SELECT id, title, kind, body, created_at, updated_at, workspace_id, uid, changed_at
  FROM notes;
DROP TABLE notes;
ALTER TABLE notes_new RENAME TO notes;
CREATE INDEX notes_by_updated   ON notes (updated_at DESC, id DESC);
CREATE INDEX notes_by_workspace ON notes (workspace_id);
CREATE UNIQUE INDEX notes_by_uid ON notes (uid);

CREATE TRIGGER tasks_sync_insert AFTER INSERT ON tasks
BEGIN
  UPDATE tasks SET
    uid = coalesce(NEW.uid, lower(hex(randomblob(16)))),
    changed_at = coalesce(NEW.changed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  WHERE id = NEW.id AND (NEW.uid IS NULL OR NEW.changed_at IS NULL);
END;
CREATE TRIGGER notes_sync_insert AFTER INSERT ON notes
BEGIN
  UPDATE notes SET
    uid = coalesce(NEW.uid, lower(hex(randomblob(16)))),
    changed_at = coalesce(NEW.changed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  WHERE id = NEW.id AND (NEW.uid IS NULL OR NEW.changed_at IS NULL);
END;
CREATE TRIGGER tasks_sync_update AFTER UPDATE OF title, status, priority, due, due_time, notes, sort, workspace_id ON tasks
WHEN NEW.changed_at IS OLD.changed_at
BEGIN
  UPDATE tasks SET changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;
CREATE TRIGGER notes_sync_update AFTER UPDATE OF title, kind, body, workspace_id ON notes
WHEN NEW.changed_at IS OLD.changed_at
BEGIN
  UPDATE notes SET changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;
CREATE TRIGGER tasks_sync_delete AFTER DELETE ON tasks
BEGIN
  INSERT OR REPLACE INTO sync_deleted (kind, uid, deleted_at)
  VALUES ('task', OLD.uid, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
CREATE TRIGGER notes_sync_delete AFTER DELETE ON notes
BEGIN
  INSERT OR REPLACE INTO sync_deleted (kind, uid, deleted_at)
  VALUES ('note', OLD.uid, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
