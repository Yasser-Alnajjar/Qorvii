-- Qorvii initial schema. Metadata only: file contents never enter the database.

CREATE TABLE workspaces (
  id                INTEGER PRIMARY KEY,
  name              TEXT    NOT NULL UNIQUE,
  color             TEXT,
  status            TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  env_json          TEXT    NOT NULL DEFAULT '{}',
  organize_template TEXT,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Folders the user granted access to. 'index_only' never touches the disk.
CREATE TABLE roots (
  id        INTEGER PRIMARY KEY,
  path      TEXT    NOT NULL UNIQUE,
  mode      TEXT    NOT NULL DEFAULT 'index_only' CHECK (mode IN ('index_only', 'managed')),
  volume_id TEXT,
  online    INTEGER NOT NULL DEFAULT 1,
  added_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE files (
  id            INTEGER PRIMARY KEY,
  root_id       INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
  rel_path      TEXT    NOT NULL,
  name          TEXT    NOT NULL,
  ext           TEXT,
  size          INTEGER NOT NULL DEFAULT 0,
  mtime         INTEGER,
  file_key      TEXT,   -- inode on macOS, File ID on Windows
  quick_hash    TEXT,   -- hash of first + last 64KB + size
  workspace_id  INTEGER REFERENCES workspaces(id) ON DELETE SET NULL,
  missing_since TEXT,
  UNIQUE (root_id, rel_path)
);
CREATE INDEX files_by_key       ON files (root_id, file_key);
CREATE INDEX files_by_hash      ON files (quick_hash, size);
CREATE INDEX files_by_workspace ON files (workspace_id);

-- Full-text search. rowid = files.id, kept in sync by the indexer.
CREATE VIRTUAL TABLE files_fts USING fts5 (name, rel_path, tags, notes);

CREATE TABLE tags (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE file_tags (
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
  PRIMARY KEY (file_id, tag_id)
);

-- A script is either a file (file_id) or a one-line command stored here (command).
CREATE TABLE scripts (
  id             INTEGER PRIMARY KEY,
  file_id        INTEGER REFERENCES files(id) ON DELETE SET NULL,
  name           TEXT    NOT NULL,
  runtime        TEXT    NOT NULL CHECK (runtime IN ('python', 'node', 'shell', 'powershell', 'command')),
  command        TEXT,
  platforms_json TEXT    NOT NULL DEFAULT '["mac","windows"]',
  params_json    TEXT    NOT NULL DEFAULT '[]',
  secrets_json   TEXT    NOT NULL DEFAULT '[]', -- secret names only; values live in the OS keychain
  workspace_id   INTEGER REFERENCES workspaces(id) ON DELETE SET NULL,
  confirm        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pins (
  id        INTEGER PRIMARY KEY,
  file_id   INTEGER REFERENCES files(id)   ON DELETE CASCADE,
  script_id INTEGER REFERENCES scripts(id) ON DELETE CASCADE,
  sort      INTEGER NOT NULL DEFAULT 0,
  CHECK ((file_id IS NULL) <> (script_id IS NULL))
);

CREATE TABLE script_runs (
  id         INTEGER PRIMARY KEY,
  script_id  INTEGER NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  started_at TEXT    NOT NULL DEFAULT (datetime('now')),
  ended_at   TEXT,
  exit_code  INTEGER,
  log_path   TEXT
);

-- List view now; a Kanban view later reads the same rows:
-- status is the column, sort is the order inside it.
CREATE TABLE tasks (
  id           INTEGER PRIMARY KEY,
  workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  priority     INTEGER NOT NULL DEFAULT 0,
  due          TEXT,
  notes        TEXT,
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX tasks_by_column ON tasks (workspace_id, status, sort);

CREATE TABLE rules (
  id           INTEGER PRIMARY KEY,
  pattern      TEXT    NOT NULL,
  workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  category     TEXT,
  priority     INTEGER NOT NULL DEFAULT 0
);

-- One batch per Organize "Apply"; undo reverses its operations.
CREATE TABLE op_batches (
  id         INTEGER PRIMARY KEY,
  root_id    INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  status     TEXT    NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'undone'))
);

CREATE TABLE operations (
  id        INTEGER PRIMARY KEY,
  batch_id  INTEGER NOT NULL REFERENCES op_batches(id) ON DELETE CASCADE,
  kind      TEXT    NOT NULL CHECK (kind IN ('move', 'rename', 'trash')),
  from_path TEXT    NOT NULL,
  to_path   TEXT,
  file_key  TEXT,
  status    TEXT    NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'skipped', 'failed', 'undone'))
);
