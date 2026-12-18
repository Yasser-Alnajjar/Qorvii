-- Notes: a note is either Markdown text or a diagram (an Excalidraw scene
-- kept as JSON). `body` holds whichever the kind says.
CREATE TABLE notes (
  id         INTEGER PRIMARY KEY,
  title      TEXT    NOT NULL,
  kind       TEXT    NOT NULL CHECK (kind IN ('markdown', 'diagram')),
  body       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX notes_by_updated ON notes (updated_at DESC, id DESC);
