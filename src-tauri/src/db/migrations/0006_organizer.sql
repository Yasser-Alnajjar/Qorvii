-- Organizer: operations learn 'mkdir' and keep what undo needs to check
-- that a file is still the one that was moved.

CREATE TABLE operations_new (
  id               INTEGER PRIMARY KEY,
  batch_id         INTEGER NOT NULL REFERENCES op_batches(id) ON DELETE CASCADE,
  kind             TEXT    NOT NULL CHECK (kind IN ('move', 'rename', 'mkdir', 'trash')),
  from_path        TEXT    NOT NULL, -- relative to the batch's root
  to_path          TEXT,
  file_key         TEXT,
  file_id          INTEGER REFERENCES files(id) ON DELETE SET NULL,
  mtime            INTEGER,          -- after the move; rename keeps it
  quick_hash       TEXT,
  set_workspace_id INTEGER,          -- the workspace Apply gave an unlabelled file
  status           TEXT    NOT NULL DEFAULT 'done'
                   CHECK (status IN ('done', 'skipped', 'failed', 'undone'))
);
INSERT INTO operations_new (id, batch_id, kind, from_path, to_path, file_key, status)
SELECT id, batch_id, kind, from_path, to_path, file_key, status FROM operations;
DROP TABLE operations;
ALTER TABLE operations_new RENAME TO operations;
CREATE INDEX operations_by_batch ON operations (batch_id);

ALTER TABLE op_batches ADD COLUMN template TEXT;
ALTER TABLE op_batches ADD COLUMN undone_at TEXT;

CREATE INDEX rules_by_priority ON rules (priority DESC, id);
