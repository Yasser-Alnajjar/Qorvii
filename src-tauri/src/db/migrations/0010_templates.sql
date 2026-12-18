-- A library of named organize templates. A rule or a workspace can point at
-- one; deleting a template just detaches it (the rule/workspace falls back).

CREATE TABLE templates (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  pattern    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE rules      ADD COLUMN template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL;
ALTER TABLE workspaces ADD COLUMN template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL;
