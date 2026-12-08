-- M3: files UI.

-- Category from the extension and name. category_of() is registered by the app
-- on every connection (files/category.rs). A virtual column costs nothing to
-- store; the index keeps the computed value for fast filters and counts.
ALTER TABLE files ADD COLUMN category TEXT
  GENERATED ALWAYS AS (category_of(ext, name)) VIRTUAL;
CREATE INDEX files_by_category ON files (workspace_id, category);
CREATE INDEX files_by_mtime    ON files (mtime);

-- A folder linked to a workspace: its files get the workspace now, and files
-- that appear in it later get it too. rel_dir '' is the whole root.
-- One workspace per folder; a deeper link wins over a shallower one.
CREATE TABLE workspace_folders (
  id           INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  root_id      INTEGER NOT NULL REFERENCES roots(id)      ON DELETE CASCADE,
  rel_dir      TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (root_id, rel_dir)
);
CREATE INDEX workspace_folders_by_workspace ON workspace_folders (workspace_id);

-- New files, and files moved while they have no workspace, join the deepest
-- linked folder they're in. Nothing is written for roots without links.
CREATE TRIGGER files_join_linked_folder_insert AFTER INSERT ON files
WHEN new.workspace_id IS NULL
 AND EXISTS (SELECT 1 FROM workspace_folders WHERE root_id = new.root_id)
BEGIN
  UPDATE files SET workspace_id = (
    SELECT wf.workspace_id FROM workspace_folders wf
    WHERE wf.root_id = new.root_id
      AND (wf.rel_dir = ''
           OR substr(new.rel_path, 1, length(wf.rel_dir) + 1) = wf.rel_dir || '/')
    ORDER BY length(wf.rel_dir) DESC LIMIT 1)
  WHERE id = new.id;
END;

CREATE TRIGGER files_join_linked_folder_move AFTER UPDATE OF rel_path ON files
WHEN new.workspace_id IS NULL
 AND EXISTS (SELECT 1 FROM workspace_folders WHERE root_id = new.root_id)
BEGIN
  UPDATE files SET workspace_id = (
    SELECT wf.workspace_id FROM workspace_folders wf
    WHERE wf.root_id = new.root_id
      AND (wf.rel_dir = ''
           OR substr(new.rel_path, 1, length(wf.rel_dir) + 1) = wf.rel_dir || '/')
    ORDER BY length(wf.rel_dir) DESC LIMIT 1)
  WHERE id = new.id;
END;

-- A file is pinned at most once.
CREATE UNIQUE INDEX pins_one_per_file ON pins (file_id) WHERE file_id IS NOT NULL;

-- Suggestions the user turned down, so they don't come back.
CREATE TABLE suggestion_dismissals (
  file_id      INTEGER NOT NULL REFERENCES files(id)      ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (file_id, workspace_id)
);

CREATE INDEX file_tags_by_tag ON file_tags (tag_id);
