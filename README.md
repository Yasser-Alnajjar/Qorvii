<p align="center">
  <img src="public/logo.svg" width="96" alt="Qorvii logo">
</p>

<h1 align="center">Qorvii</h1>

<p align="center">
  Your files, scripts, notes and tasks, organized by company. On your computer, offline.
</p>

<p align="center">
  <a href="https://github.com/Yasser-Alnajjar/Qorvii/releases/latest"><strong>Download for macOS and Windows</strong></a>
  ·
  <a href="docs/INSTALL.md">Install guide</a>
</p>

<p align="center">
  <img src="docs/screenshots/overview.png" alt="A workspace's Overview in Qorvii: open tasks, recent notes, files by type and linked folders" width="900">
</p>

---

If you work with several companies or clients, their files end up spread across folders, disks and cloud drives. Their deploy scripts, notes and to-dos sit somewhere else. Qorvii gives each company its own **workspace** and brings everything for it together, **without copying or moving your files**.

- **Works offline.** No account, no Qorvii server, nothing uploaded.
- **Your files stay where they are.** Qorvii keeps only names, paths, sizes and dates. It doesn't read what's in your documents; it only reads a small piece of each file to recognize it after a move or rename.
- **Nothing moves unless you approve it.** Even then you can undo the whole change in one click.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/tasks.png" alt="Tasks on a Kanban board"><p align="center"><b>Tasks</b>: a list or a Kanban board</p></td>
    <td width="50%"><img src="docs/screenshots/notes.png" alt="A note with headings, a table and a checklist"><p align="center"><b>Notes</b>: rich documents and diagrams</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/files.png" alt="The files linked to a workspace, filtered by type"><p align="center"><b>Files</b>: every file for a company in one list</p></td>
    <td width="50%"><img src="docs/screenshots/search.png" alt="Search showing files, folders and tasks for one word"><p align="center"><b>Search</b>: files, notes, tasks and scripts in one place</p></td>
  </tr>
</table>

## Features

### Workspaces
One workspace per company or client. Each one holds its files and folders, scripts, notes, tasks and environment values, and has an **Overview** of what's going on. When a project ends, **archive** the workspace instead of deleting it.

### Files
Add the folders you work in. Qorvii indexes them and keeps up with changes as they happen. Link a file or a whole folder to a workspace; files added to that folder later are linked too. Tag and pin files. Qorvii follows a file you rename or move, so it keeps its workspace and tags.

### Organize
In folders you set to **Managed**, Qorvii can tidy up for you:

1. **Plan:** it works out a new place for each file from a template, for example `{workspace}/{category}/{year}/{name}`.
2. **Preview:** you see each change as before → after and untick anything you want left alone.
3. **Apply**, then **Undo** the whole batch whenever you like.

Qorvii never deletes a file, never overwrites one (a taken name becomes `report (2).pdf`) and never moves files to another disk. Folders left as **Index only** (the default) are never written to.

### Scripts
Run your `.sh`, `.py`, `.js` and `.ps1` scripts, or one-line commands, from the app on macOS and Windows. A short comment header at the top of a script sets its name, workspace, parameters and secrets:

```bash
# @name: Deploy staging
# @workspace: company-x
# @param: host = staging.company-x.com
# @secret: DEPLOY_TOKEN
# @confirm: true
```

Secrets are kept in the system keychain and hidden in the output. Every run is logged with its status, exit code and duration.

### Notes and diagrams
Write notes in a rich editor with tables, checklists and code blocks, or draw diagrams on a canvas. Export a note as PDF, Word, Markdown, HTML or plain text.

### Tasks
A list or a Kanban board with Todo, In progress and Done, plus priority and due date. Qorvii notifies you before a task is due.

### Search
Press `Cmd+K` on macOS or `Ctrl+K` on Windows to search file names, tags, scripts, tasks and notes in one place. You can also open search from any app with a global shortcut.

### Sync between your devices
Choose a folder in a cloud drive you already use (iCloud Drive, Dropbox, OneDrive, Google Drive) on each device. Your workspaces, tasks and notes stay the same on all of them. Folders, files, scripts, environment values and secrets stay on each device.

### Backup and restore
Save everything (workspaces, folders, tags, pins, rules, notes, tasks and settings) to one file, and restore it on this computer or a new one, from **Settings**.

### Work with AI tools
Qorvii can connect to Claude Code, Claude Desktop, Cursor or any other tool that supports MCP. The tool can then read your notes and tasks, and add notes, diagrams and tasks. It runs on your computer and nothing is uploaded. You can make the connection read-only. To set it up, go to **Settings → AI tools**.

### Made for you
Light and dark themes with an accent color you choose, in English and Arabic (right-to-left). A short tour shows you around on first launch.

## Requirements

| System | Version |
| --- | --- |
| macOS | 11 Big Sur or later, Apple silicon (M1 and later) |
| Windows | 10 or 11, 64-bit |

Intel Macs are not supported yet.

## Install

Download the latest release from the [Releases page](https://github.com/Yasser-Alnajjar/Qorvii/releases/latest):

- **macOS:** `Qorvii_<version>_aarch64.dmg`
- **Windows:** `Qorvii_<version>_x64-setup.exe` (recommended, no admin rights needed) or `.msi`

The first time you open Qorvii, macOS or Windows may warn that the app comes from an unidentified developer. The [install guide](docs/INSTALL.md) shows how to open it safely.

Qorvii checks for updates when it starts and offers to install them. You can also check in **Settings → Updates**.

## Privacy

Qorvii has no servers, no account, no analytics and no tracking. Your data lives in a local database on your computer, and your secrets are in your system keychain. Only two things use the network:

- The update check, which downloads release information from GitHub.
- Sync, but only if you turn it on. It writes to a cloud folder you choose, and your cloud drive's own app does the uploading.

Uninstalling Qorvii never touches your files.

## Support

Found a bug or have an idea? [Open an issue](https://github.com/Yasser-Alnajjar/Qorvii/issues). Please include your system (macOS or Windows and its version) and your Qorvii version, which you can find in **Settings**.

## For developers

Qorvii is built with Tauri 2, Rust, React, TypeScript and SQLite. To build it, run it and contribute, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). To publish a release, see [docs/RELEASE.md](docs/RELEASE.md).

## License

[MIT](LICENSE) © 2026 Yasser Alnajjar
