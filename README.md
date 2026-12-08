# Qorvii

Offline desktop app (macOS + Windows) that organizes files, scripts and tasks per workspace (one per company). Files stay where they are: Qorvii stores metadata only.

Stack: Tauri 2 · Rust · React + Vite + TypeScript · SQLite + FTS5.

## Run

```bash
npm install
npm run tauri dev
```

Rust tests:

```bash
cd src-tauri && cargo test
```

## Layout

```
src-tauri/src/
  db/          SQLite open + migrations (db/migrations/*.sql)
  indexer/     scan, watcher, file identity        (phase 1)
  organizer/   plan, preview, apply, undo          (phase 3)
  scripts/     header parser, runner mac/win       (phase 2)
  commands.rs  Tauri commands for the UI
src/
  lib/api.ts   typed invoke wrappers
  features/    workspaces, files, scripts, tasks
```

## Decisions (v1)

- Windows shell scripts: PowerShell only (PowerShell 7, fallback Windows PowerShell 5.1). No Git Bash / WSL.
- Cross-platform scripts: Python and Node.js.
- Tasks: list view with Todo / In Progress / Done, priority, due date. Kanban later on the same `tasks` table. Reminders after MVP.
# Qorvii
# Qorvii
# Qorvii
