-- M6: scripts.

-- Folders whose .py, .js, .sh and .ps1 files are scripts. rel_dir '' is the
-- whole root. Like workspace_folders, a folder inside an added root.
CREATE TABLE script_folders (
  id         INTEGER PRIMARY KEY,
  root_id    INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
  rel_dir    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (root_id, rel_dir)
);

-- The files of a file script. deploy.sh and deploy.ps1 in one folder are
-- one script with two files; the runner picks the one for this computer.
-- header_json is the parsed header, read again when mtime changes.
CREATE TABLE script_files (
  file_id     INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  script_id   INTEGER NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  runtime     TEXT    NOT NULL,
  mtime       INTEGER,
  header_json TEXT    NOT NULL DEFAULT '{}'
);
CREATE INDEX script_files_by_script ON script_files (script_id);

-- How each run went. status: running, ok (exit 0), failed (other exit
-- code), stopped, timeout, error (couldn't start, or the app quit).
ALTER TABLE script_runs ADD COLUMN status      TEXT NOT NULL DEFAULT 'running';
ALTER TABLE script_runs ADD COLUMN runtime     TEXT;
ALTER TABLE script_runs ADD COLUMN duration_ms INTEGER;
ALTER TABLE script_runs ADD COLUMN message     TEXT;
CREATE INDEX script_runs_by_script ON script_runs (script_id, id);
