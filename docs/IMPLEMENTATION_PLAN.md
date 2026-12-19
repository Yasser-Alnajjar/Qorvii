# Qorvii · Implementation plan

This plan builds on three things:

- The design doc (`docs/Qorvii-Plan.md`).
- The UI design on the canvas (`Qorvii-project-ui`).
- The current scaffold: Tauri 2.13, React 19, and SQLite with migration `0001`.

The work is split into 9 milestones, M0 to M8. Each one ships a working, tested app before the next one starts.

## Decisions to confirm before M0

These changed or came up during the UI design, and the design doc doesn't cover them yet:

1. **Tasks are independent:** Tasks is now its own page in the sidebar, and a workspace is only an optional label on a task.
   - Deleting a workspace keeps its tasks and only removes the label. So `tasks.workspace_id` becomes `ON DELETE SET NULL` instead of `CASCADE`.
   - The design doc needs the same change.
2. **Priority levels:** The UI shows High, Medium and Low. Proposal: store `priority` as a number, where 1 = Low, 2 = Medium and 3 = High, with 2 as the default.
3. **UI look:** Teal accent `#0b5d63`, light and dark themes, and the Inter and JetBrains Mono fonts. This holds until we finalize the look on the canvas.

## M0 · Engineering foundation

Goal: a clean structure to build everything else on, with no new features.

**Repo:**

- First commit with the current scaffold.
- One branch per milestone.
- Ready-made scripts: `npm run lint`, `npm run typecheck`, `cargo fmt`, `cargo clippy` and `cargo test`.

**Rust core:**

- `error.rs`: a single `AppError` type that serializes to a clear message for the UI.
- Every command returns `Result<T, AppError>`.
- All DB and disk work runs inside `tauri::async_runtime::spawn_blocking`, so the UI never freezes.
- Migration `0002`: rebuilds `tasks` with `ON DELETE SET NULL` and the default `priority`, if decisions 1 and 2 are confirmed. This has to be a new migration rather than an edit to `0001`, because `0001` has already been applied on your machine.

**UI:**

- Design tokens in `src/styles/tokens.css`: the same variables as the canvas (`--bg`, `--ink`, `--muted`, `--rule` and `--accent`), with light and dark versions.
- Fonts are bundled locally through `@fontsource/inter` and `@fontsource/jetbrains-mono`, because the app is offline and can't rely on Google Fonts.
- The shell: the sidebar in the same order as the design (Search, Tasks, Workspaces, Global, Folders), plus the content area.
- Routing with `react-router` (memory router), plus `@tanstack/react-query` for `invoke` calls and caching.
- Typed wrappers for the commands in `src/lib/api.ts`.

**Done when:** the app opens with the new shell in light and dark, and lint and tests pass.

## M1 · Workspaces

**Rust:**

- Commands: `workspace_list`, `workspace_create`, `workspace_update` (name, colour and env), and `workspace_archive` / `workspace_unarchive`.
- No delete in the first release. Archiving is the only way to remove a workspace.

**UI:**

- The list in the sidebar, with a collapsed Archived group under it.
- A dialog to create and edit a workspace.
- The workspace page, with tabs for Files, Scripts, Notes and Env. The tabs stay empty in this milestone.
- An Env editor: a list of keys and values.

**Tests:** CRUD, archive and unarchive, and rejecting duplicate names.

## M2 · Folders and indexer

The biggest milestone. Everything after it depends on it.

**Adding a folder:**

- `tauri-plugin-dialog` to pick the folder.
- The command is `root_add`, and new folders start in `index_only` mode.
- `root_remove` removes the metadata only and never touches the disk.
- `root_set_mode` changes the mode.

**Scan:**

- Uses `walkdir` and runs on a separate thread.
- Writes to the DB in batches of 500 files per transaction.
- Sends progress to the UI with `app.emit("index://progress")`.
- Ignores `.git`, `node_modules`, `.DS_Store`, `Thumbs.db` and temp files by default. The ignore list can be edited.

**File identity:**

- On macOS: `MetadataExt::ino()` together with `dev()`.
- On Windows: the File ID, through the `file-id` crate.
- `quick_hash`: the first and last 64KB plus the size, hashed with `blake3`. It's computed only for new files or files whose mtime changed.

**Watcher:**

- `notify` with `notify-debouncer-full`, with a delay of about 500ms.
- On a rename or move inside the root, the path is updated using the `file_key`.
- When a file disappears it gets `missing_since`, and after 30 days it's removed from the index.

**Other cases:**

- External disks: if one isn't connected, its root gets `online = 0` and all its metadata is kept as is.
- FTS: `files_fts` is updated on every insert, update and delete.

**Tests:**

- Scanning a temp folder.
- A rename keeps the same `id`.
- A deleted file gets marked `missing`.
- Files on the ignore list never enter the index.

**Done when:**

- A folder with about 50,000 files finishes scanning in under a minute on macOS.
- Nothing is ever written to disk in Index only mode.

## M3 · Files UI

**Rust:**

- `files_query`: filters by workspace, category, tag and root, plus sorting and pagination.
- `file_assign_workspace`, which can also assign a whole folder.
- `tag_add`, `tag_remove`, `pin_add` and `pin_remove`.
- `category_of(ext, name)`: a standalone function with its own tests. The Organizer will reuse it later.

**UI:**

- The files table as designed, using `@tanstack/react-virtual` so it stays fast with thousands of files.
- Category chips, the pinned row, Suggested files from the rules with accept or reject, and missing files shown faded.
- Per-file actions: Open, Reveal in Finder or Explorer (`tauri-plugin-opener`), Copy path, assign a workspace, tags and pin.

**Done when:** the table stays smooth with 50,000 files.

## M4 · Search ⌘K

**Rust:**

- `search(q, scope)`: FTS5 for files and `LIKE` for scripts and tasks, with results grouped by type.
- Archived workspaces are left out unless asked for.

**UI:**

- A palette that opens with ⌘K on macOS and Ctrl+K on Windows, inside the app.
- Filters and keyboard navigation.
- Shortcuts: ↵ opens, ⌘↵ reveals, and ⌘C copies the path.

**Done when:** results appear in under 50ms on an index of 50,000 files.

## M5 · Tasks (separate page)

**Rust:**

- `task_list`, `task_create`, `task_update`, `task_delete`, `task_clear_done` and `task_reorder`.
- `sort` is kept per status, so the Kanban view is ready to add later.

**UI:**

- The page as designed:
  - Add with Enter, with priority, workspace and due date.
  - Clicking the circle moves a task from Todo to In progress to Done.
  - Delete, and Clear done.
  - Filters by status and by workspace.
- The counter in the sidebar updates on its own.

**Tests:**

- Deleting a workspace keeps the task and sets `workspace_id = NULL`.
- Status accepts only the 3 allowed values.

## M6 · Scripts

**Parser:**

- A module in `scripts/header.rs` that reads `@name`, `@workspace`, `@param`, `@secret`, `@confirm` and `@platforms`.
- Understands comments that start with `#` or `//`.
- Tested on many examples, including malformed headers.

**Registration:**

- Any `.py`, `.js`, `.sh` or `.ps1` file inside the script roots is registered automatically.
- Two files with the same name, like `deploy.sh` and `deploy.ps1`, are registered as one script.
- Commands are added by hand.

**Runner:**

- **macOS:** PATH is read once from `zsh -l -c 'echo $PATH'`. `.sh` runs with `/bin/zsh -l`.
- **Windows:** `pwsh`, or `powershell.exe -NoProfile -ExecutionPolicy Bypass -File` if it isn't installed. `.sh` files show as "not available on Windows".
- **Python and Node:** `python3` on macOS, and `py -3` then `python` on Windows. `node` on both. If the interpreter is missing, a clear message says so.
- Params are passed as uppercase environment variables. The value comes from the form first, then the workspace Env, then the default.
- Output reaches the UI live through `tauri::ipc::Channel`, with stdout and stderr kept separate.
- **Stop:** ends the process and every process it started. On macOS through a process group, and on Windows through a Job Object.
- The timeout is configurable.
- The log is saved in the app data folder, and every run is recorded in `script_runs`.

**Secrets:**

- Stored with the `keyring` crate in the Keychain on macOS or Credential Manager on Windows, and removed from there too.
- Secret values are scrubbed from logs and output and replaced with `•••`.

**UI:** the Scripts screen as designed, with the params form, the secret status, the Run button, a confirm prompt when the script has `@confirm`, the console, and recent runs.

**Done when:** the same `.py` script runs on macOS and Windows, and `.ps1` runs on Windows PowerShell 5.1.

## M7 · Organizer

**Rules:**

- The `rules` table, with a screen to edit it.
- Rules suggest a workspace and category for files that don't have one.

**Plan:**

- A pure function: it takes the files, the template and the rules, and returns the plan. It never touches the disk, and it has extensive tests.
- Template placeholders: `{workspace}`, `{category}`, `{year}` and `{name}`.

**Apply:**

- Only allowed in roots in `managed` mode.
- Before each operation:
  - Check that the mtime and hash haven't changed since the plan was made.
  - Check that the destination is on the same disk.
  - If the name is taken, add a number to the name instead of overwriting the file.
- Uses `std::fs::rename` only. No delete; the most it ever does is move a file to the trash with the `trash` crate.
- Each operation is written to `operations` as soon as it finishes, so undo still works if the app crashes halfway.

**Undo:**

- Reverses the batch, last operation first.
- If a file changed since Apply, it's skipped and you're told.

**UI:** the preview dialog as designed: the template, the counts, the before → after table with a checkbox per file, and Apply. Plus a list of past batches, each with an Undo button.

**Done when:** tests on a temp folder run apply and then undo, and the result matches the original exactly.

## M8 · Release prep

**Features:**

- A global shortcut that opens search from anywhere, through `tauri-plugin-global-shortcut`.
- A Settings page with:
  - Theme: light, dark or system.
  - Accent colour.
  - The ignore list.
  - How long missing files are kept.
  - Script timeout.
- An app icon, and onboarding on first launch ("Add your first folder").

**Build:**

- **macOS:** `.dmg` with signing and notarization, which need an Apple Developer account.
- **Windows:** `.msi` or NSIS, ideally with code signing.
- A full test pass on a real Windows machine or VM.
- CI on GitHub Actions: build and test on `macos-latest` and `windows-latest`.

## Order

```
M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8
```

- **M5 (Tasks):** doesn't depend on M2 or M3, so it can come right after M1 if you want to use tasks early.
- **M6 (Scripts):** depends on M2, because scripts are registered from indexed folders.
- **M7 (Organizer):** depends on M2 and M3.

## Not in the first release

- A web version: it would need a server, and Qorvii has none.

Kanban, reminders (deadline alerts), Git Bash / WSL on Windows, and sync between one person's devices through a folder in their own cloud came after the first release.
- Searching inside file contents. Search covers names, paths, tags and notes only.
