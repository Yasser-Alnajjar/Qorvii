-- Scripts the person chose to ignore. The file stays indexed and where it is;
-- it just isn't offered as a script. Keyed by the file's place (not its id),
-- so it holds when the file is indexed again. `name` is for the list that
-- lets them bring it back.
CREATE TABLE script_ignored (
  root_id      INTEGER NOT NULL REFERENCES roots(id)      ON DELETE CASCADE,
  rel_path     TEXT    NOT NULL,
  name         TEXT    NOT NULL,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (root_id, rel_path)
);
CREATE INDEX script_ignored_by_workspace ON script_ignored (workspace_id);
