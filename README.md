# Qorvii

Offline desktop app (macOS + Windows) that organizes files, scripts and tasks per workspace (one per company). Files stay where they are: Qorvii stores metadata only.

Stack: Tauri 2 · Rust · React + Vite + TypeScript · SQLite + FTS5.

## Install

See [docs/INSTALL.md](docs/INSTALL.md) for installing a release, including the macOS first-launch warning.

## Run

```bash
npm install
npm run tauri dev
```

Checks (all of them run with `npm run check`):

```bash
npm run typecheck     # tsc
npm run lint          # eslint
npm run rust:fmt      # cargo fmt (rust:fmt:check to verify only)
npm run rust:clippy   # cargo clippy, warnings are errors
npm run rust:test     # cargo test
```

## Layout

```
src-tauri/src/
  db/          SQLite open + migrations (db/migrations/*.sql)
  indexer/     scan, watcher, file identity        (phase 1)
  organizer/   plan, preview, apply, undo          (phase 3)
  scripts/     header parser, runner mac/win       (phase 2)
  commands.rs  Tauri commands for the UI (async, Result<T, AppError>)
  error.rs     AppError: serializes to { kind, message }
src/
  app/         router (memory), react-query client, theme
  components/  shell, sidebar, icons
  pages/       one per route
  lib/api.ts   typed invoke wrappers (throw ApiError)
  styles/      tokens.css (light/dark), base, shell
```

DB and disk work always runs through `Db::call`, which uses `spawn_blocking`.

## Decisions (v1)

- Windows shell scripts: PowerShell only (PowerShell 7, fallback Windows PowerShell 5.1). No Git Bash / WSL.
- Cross-platform scripts: Python and Node.js.
- Tasks: list view with Todo / In Progress / Done, priority, due date. Kanban later on the same `tasks` table. Reminders after MVP.
