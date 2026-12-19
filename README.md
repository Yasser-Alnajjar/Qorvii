# Qorvii

Offline desktop app (macOS + Windows) that organizes files, scripts and tasks per workspace (one per company). Files stay where they are: Qorvii stores metadata only.

Stack: Tauri 2 · Rust · React + Vite + TypeScript · SQLite + FTS5.

## The idea

If you work with several companies or clients, your files end up scattered across folders, disks and sync services, mixed with personal files, and your deploy scripts and to-dos live somewhere else again. Qorvii gives each company its own **workspace** and ties everything for that company together, **without copying or moving a single file** unless you ask it to.

You give the app access to folders. It indexes them (names, paths, sizes and dates; it reads a small part of each file only to recognize it after a move or rename) and lets you link files to workspaces. All the extra information (workspaces, tags, pins, notes) lives in a local SQLite database. Everything works offline.

### Workspaces

A workspace is one company or client. It holds:

- **Files and folders**, linked by path. Linking a whole folder also covers files that appear in it later; a deeper link wins over a shallower one.
- **Scripts** for that company (deploy, DB backup, ...).
- **Tasks**, as an optional label (tasks also have their own page, and survive deleting a workspace).
- **Notes** and **Env** values (`HOST`, `VPN_NAME`, ...) that scripts can use.

When you stop working with a company, you **archive** the workspace instead of deleting it. Anything that doesn't belong to a company stays in **Global** (pinned files, a general script library).

### Two modes per folder

| Mode | What Qorvii does |
| --- | --- |
| **Index only** (default) | Scans and watches the folder. Never writes to the disk. Good for synced company folders or anything nobody should touch. |
| **Managed** | Same as above, plus the **Organize** button, which can move and rename files *inside the same folder*. You can switch back at any time. |

### Organize: plan, preview, apply, undo

Organize first builds the whole plan in memory; nothing moves until you approve.

1. **Plan**: computes a new location for every file from a template, for example `{workspace}/{category}/{year}/{name}`, so `Work/Invoice-March.pdf` becomes `Work/CompanyX/Finance/2026/Invoice-March.pdf`. The category (Documents, Images, Code, Archives, Finance, Contracts, ...) comes from the extension and name, and per-workspace rules can override it.
2. **Preview**: shows before → after; untick any file you don't want moved.
3. **Apply**: runs the plan and records every operation in a batch.
4. **Undo**: reverses the whole batch in one click.

Fixed guarantees: **no delete** (at most the Trash / Recycle Bin), **no overwrite** (a taken name becomes `report (2).pdf`), **no move to another disk**, and a file that changed after the plan is **skipped**.

### Files are tracked, not just their paths

Every file gets a `file_key` (inode on macOS, File ID on Windows) that survives renames and moves on the same disk, plus a `quick_hash` (first and last 64KB plus size) as a fallback. So moving a file in Finder doesn't lose its workspace or tags.

| Event | What Qorvii does |
| --- | --- |
| Rename or move inside the root | Same `file_key`, only the path is updated |
| File deleted and recreated | Looks it up by `quick_hash` and size, and suggests relinking |
| File can't be found | Marked `missing`, kept in the index for 30 days |
| External disk not connected | The root goes offline and its metadata is kept as is |

### Scripts

Scripts (`.py`, `.js`, `.sh`, `.ps1`, or one-line commands) are discovered in folders you choose and can be run from the app on both systems. A script describes itself in a comment header at the top of the file:

```
# @name: Deploy staging
# @workspace: company-x
# @param: host = staging.company-x.com
# @secret: DEPLOY_TOKEN
# @confirm: true
# @platforms: mac, windows
```

Parameters are passed as environment variables, secret values are kept in the OS keychain (never in the database), and every run is logged with its status, exit code and duration.

### Tasks, search and pins

- **Tasks**: a list with Todo / In Progress / Done, priority and due date.
- **Search** (`Cmd+K` on macOS, `Ctrl+K` on Windows): one palette for file names, tags, scripts, tasks and notes. Archived workspaces appear only if you enable that filter.
- **Sync between your devices** (Settings): pick a folder in a cloud you already use (iCloud Drive, Dropbox, OneDrive, Google Drive) on each device. Workspaces, tasks and notes stay the same everywhere; the later change wins. Each device writes only its own file in `Qorvii Sync/devices/`, so the cloud never sees two devices write one file. Env values, secrets, folders, files and scripts stay on each device. There is no Qorvii server and no account.
- **Pins**: keep important files and scripts one click away.

More detail: [docs/Qorvii-Plan.md](docs/Qorvii-Plan.md) (design) and [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) (milestones).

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

- Windows shell scripts: PowerShell 7, falling back to Windows PowerShell 5.1. `.sh` runs with Git Bash when Git for Windows is installed, otherwise in WSL.
- Cross-platform scripts: Python and Node.js.
- No Qorvii server, no accounts and no web version: sync goes through a folder the user picks in their own cloud.
- Tasks: a list or a Kanban board (drag cards, or Alt + arrows) on the same `tasks` table, with Todo / In Progress / Done, priority and due date. Deadline alerts notify before a task is due.
