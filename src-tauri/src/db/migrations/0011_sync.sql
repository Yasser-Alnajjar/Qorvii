-- Sync through a folder the user picks: every workspace, task and note gets an
-- id that is the same on every device (`uid`) and the time it last changed
-- (`changed_at`, UTC to the millisecond, so string order is time order).
-- Deletions are remembered in `sync_deleted`, so another device deletes too.
--
-- Triggers keep these up to date for every writer: the app, the MCP server
-- and sync itself. An UPDATE that sets `changed_at` (sync applying another
-- device's change) keeps the time it was given; any other UPDATE stamps now.

ALTER TABLE workspaces ADD COLUMN uid TEXT;
ALTER TABLE workspaces ADD COLUMN changed_at TEXT;
ALTER TABLE tasks ADD COLUMN uid TEXT;
ALTER TABLE tasks ADD COLUMN changed_at TEXT;
ALTER TABLE notes ADD COLUMN uid TEXT;
ALTER TABLE notes ADD COLUMN changed_at TEXT;

UPDATE workspaces SET uid = lower(hex(randomblob(16))), changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
UPDATE tasks      SET uid = lower(hex(randomblob(16))), changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
UPDATE notes      SET uid = lower(hex(randomblob(16))), changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

CREATE UNIQUE INDEX workspaces_by_uid ON workspaces (uid);
CREATE UNIQUE INDEX tasks_by_uid      ON tasks (uid);
CREATE UNIQUE INDEX notes_by_uid      ON notes (uid);

CREATE TABLE sync_deleted (
  kind       TEXT NOT NULL CHECK (kind IN ('workspace', 'task', 'note')),
  uid        TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (kind, uid)
);

-- New rows: an id and a time, unless sync gave them.
CREATE TRIGGER workspaces_sync_insert AFTER INSERT ON workspaces
BEGIN
  UPDATE workspaces SET
    uid = coalesce(NEW.uid, lower(hex(randomblob(16)))),
    changed_at = coalesce(NEW.changed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  WHERE id = NEW.id AND (NEW.uid IS NULL OR NEW.changed_at IS NULL);
END;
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

-- Edits: stamped now, unless the statement set the time itself. Only what
-- syncs counts: a workspace's env and template stay on this device.
CREATE TRIGGER workspaces_sync_update AFTER UPDATE OF name, color, status ON workspaces
WHEN NEW.changed_at IS OLD.changed_at
BEGIN
  UPDATE workspaces SET changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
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

CREATE TRIGGER workspaces_sync_delete AFTER DELETE ON workspaces
BEGIN
  INSERT OR REPLACE INTO sync_deleted (kind, uid, deleted_at)
  VALUES ('workspace', OLD.uid, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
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
