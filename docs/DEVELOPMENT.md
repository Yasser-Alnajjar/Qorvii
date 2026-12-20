# Developing Qorvii

Qorvii is a [Tauri 2](https://tauri.app) app: a Rust backend with a React + TypeScript + Vite frontend, and SQLite (with FTS5) for storage.

## Requirements

- Node.js 22 and npm
- Rust (stable) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system
- macOS 11+ or Windows 10/11

## Run

```bash
npm install
npm run tauri dev
```

To run it with an empty database, separate from the copy you use every day, give it another identifier. Its data then goes to its own folder:

```bash
npx tauri dev --config '{"identifier":"com.qorvii.dev"}'
```

## Checks

`npm run check` runs every check that has to pass before a release:

```bash
npm run typecheck       # tsc
npm run lint            # eslint, no warnings allowed
npm run rust:fmt        # cargo fmt (rust:fmt:check only verifies)
npm run rust:clippy     # cargo clippy, warnings are errors
npm run rust:test       # cargo test
```

## Project layout

```
src-tauri/src/
  db/          SQLite: opening, migrations (db/migrations/*.sql), backup and restore
  indexer/     folder scans, file watcher, file identity across renames and moves
  organizer/   Organize: plan, preview, apply, undo
  scripts/     script header parser, runner for macOS and Windows, keychain secrets
  search/      search across files, tags, scripts, tasks and notes
  sync/        sync through a cloud folder the user picks
  mcp/         MCP server over stdio for AI tools (qorvii --mcp)
  commands.rs  Tauri commands the UI calls (async, Result<T, AppError>)
  error.rs     AppError, serialized as { kind, message }
src/
  app/         router, react-query client, theme
  components/  shell, sidebar, notes, scripts, tasks, organize, tour...
  pages/       one per route
  i18n/        English strings and the Arabic translation (ar.ts)
  lib/         typed invoke wrappers (api.ts), queries, helpers
  styles/      design tokens (light and dark) and base styles
```

Database and disk work always runs through `Db::call`, which uses `spawn_blocking`, so the UI never waits on it.

## Configuration

`app.config.json` is the one place for the app's name, version, identifier, description and author. `npm run sync-config` copies them into `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. It runs by itself before `dev`, `build` and `tauri`, and `npm run check` fails if those files are out of date. Don't edit those fields in the other three files.

## Where data lives

| | macOS | Windows |
| --- | --- | --- |
| Database (`qorvii.db`) | `~/Library/Application Support/com.yasseralnajjar.qorvii/` | `%APPDATA%\com.yasseralnajjar.qorvii\` |
| Script logs | `logs/` next to the database | `logs\` next to the database |
| Secrets | Keychain, service `Qorvii` | Credential Manager, service `Qorvii` |

Settings are in the database's `settings` table. The theme and accent color are kept in the web view's local storage, so the first paint already uses them.

## Design decisions

- **Windows scripts:** PowerShell 7, falling back to Windows PowerShell 5.1. `.sh` runs with Git Bash when Git for Windows is installed, otherwise in WSL.
- **Cross-platform scripts:** Python and Node.js.
- **No servers:** there's no Qorvii server, no account and no web version. Sync goes through a folder the user picks in their own cloud drive.
- **Tasks:** a list and a Kanban board (drag cards, or Alt + arrow keys) on the same `tasks` table.

More background is in [Qorvii-Plan.md](Qorvii-Plan.md) (design) and [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) (milestones).

## Contributing

1. Fork the repository and create a branch.
2. Make your change, and run `npm run check`.
3. Open a pull request that says what changed and why.

For a bug, please open an issue with steps to reproduce it, your system and your Qorvii version.

## Releasing

See [RELEASE.md](RELEASE.md).
