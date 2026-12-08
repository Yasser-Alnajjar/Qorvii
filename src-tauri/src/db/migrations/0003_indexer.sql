-- M2: folders and indexer.

-- When the last full scan of a root finished (NULL until the first one).
ALTER TABLE roots ADD COLUMN last_scan_at TEXT;

-- Small app-wide settings as JSON values, such as the ignore list.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX files_missing ON files (root_id, missing_since);

-- Keep files_fts in step with files. Tags and notes are filled in by later
-- milestones; renames and moves only touch name and rel_path.
CREATE TRIGGER files_fts_insert AFTER INSERT ON files BEGIN
  INSERT INTO files_fts (rowid, name, rel_path, tags, notes)
  VALUES (new.id, new.name, new.rel_path, '', '');
END;

CREATE TRIGGER files_fts_rename AFTER UPDATE OF name, rel_path ON files BEGIN
  UPDATE files_fts SET name = new.name, rel_path = new.rel_path WHERE rowid = new.id;
END;

CREATE TRIGGER files_fts_delete AFTER DELETE ON files BEGIN
  DELETE FROM files_fts WHERE rowid = old.id;
END;

-- Rows written before the triggers existed.
INSERT INTO files_fts (rowid, name, rel_path, tags, notes)
SELECT id, name, rel_path, '', '' FROM files
WHERE id NOT IN (SELECT rowid FROM files_fts);
