-- A workspace's own ignore list, written like the global one (a JSON array of
-- .gitignore lines). It applies inside every folder linked to the workspace,
-- as if a .gitignore sat at that folder's top, on top of the global list.
-- Like env, it stays on this device: linked folders don't sync either.
ALTER TABLE workspaces ADD COLUMN ignore_json TEXT NOT NULL DEFAULT '[]';
