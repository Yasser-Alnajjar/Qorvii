//! Tauri commands the UI calls through `invoke`.
//!
//! Every command is `async`, returns `AppResult<T>`, and does its DB or disk
//! work through `Db::call`, which runs on a blocking thread.

use serde::Serialize;
use tauri::State;

use crate::db::{self, Db};
use crate::error::{AppError, AppResult};
use crate::files::assign::{self, LinkedFolder};
use crate::files::tags::{self, TagCount};
use crate::files::{self, Facets, FileRow, Filter, Page, Sort, pins};
use crate::indexer::roots::{self, Mode, Root};
use crate::indexer::{Indexer, Status, ignore};
use crate::notes::{self, NewNote, Note, NotePatch, NoteSummary};
use crate::organizer::{
    self, ApplyReport, Batch, Plan, PlanItem, Rule, RuleInput, SavedTemplate, TemplateInput,
    UndoReport,
};
use crate::scripts::runner::{self, ActiveRun, RunEvent, Runner};
use crate::scripts::{self, CommandInput, RunSummary, Script, ScriptFolder, SyncStats, secrets};
use crate::search::{self, Results};
use crate::settings::{self, Settings, SettingsPatch};
use crate::sync;
use crate::tasks::{self, NewTask, Task, TaskPatch};
use crate::workspaces::{self, NewWorkspace, Workspace, WorkspacePatch};

#[derive(Serialize)]
pub struct AppInfo {
    version: String,
    db_path: String,
    schema_version: u32,
    /// This program, so Settings can show the command that starts the MCP
    /// server (`<exe_path> --mcp`).
    exe_path: String,
}

/// The MCP servers (AI tools) connected right now. Read from the files each
/// running server touches, so a tool that has quit or crashed drops out.
#[tauri::command]
pub async fn mcp_status(db: State<'_, Db>) -> AppResult<Vec<crate::mcp::presence::Client>> {
    let dir = db.path().parent().map(std::path::Path::to_path_buf);
    Ok(dir
        .map(|d| crate::mcp::presence::active(&d, std::time::SystemTime::now()))
        .unwrap_or_default())
}

#[tauri::command]
pub async fn app_info(app: tauri::AppHandle, db: State<'_, Db>) -> AppResult<AppInfo> {
    let schema_version = db.call(|c| Ok(db::schema_version(c)?)).await?;
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        db_path: db.path().display().to_string(),
        schema_version,
        exe_path: std::env::current_exe()
            .map(|p| p.display().to_string())
            .unwrap_or_default(),
    })
}

// Workspaces. No delete in the first release: archive is the only way out.

#[tauri::command]
pub async fn workspace_list(db: State<'_, Db>) -> AppResult<Vec<Workspace>> {
    db.call(|c| workspaces::list(c)).await
}

#[tauri::command]
pub async fn workspace_create(db: State<'_, Db>, input: NewWorkspace) -> AppResult<Workspace> {
    db.call(move |c| workspaces::create(c, input)).await
}

#[tauri::command]
pub async fn workspace_update(
    db: State<'_, Db>,
    id: i64,
    patch: WorkspacePatch,
) -> AppResult<Workspace> {
    db.call(move |c| workspaces::update(c, id, patch)).await
}

#[tauri::command]
pub async fn workspace_set_template(
    db: State<'_, Db>,
    id: i64,
    template_id: Option<i64>,
) -> AppResult<Workspace> {
    db.call(move |c| workspaces::set_template(c, id, template_id))
        .await
}

#[tauri::command]
pub async fn workspace_archive(db: State<'_, Db>, id: i64) -> AppResult<Workspace> {
    db.call(move |c| workspaces::set_archived(c, id, true))
        .await
}

#[tauri::command]
pub async fn workspace_unarchive(db: State<'_, Db>, id: i64) -> AppResult<Workspace> {
    db.call(move |c| workspaces::set_archived(c, id, false))
        .await
}

/// What deleting a workspace would take with it, for the confirmation.
#[tauri::command]
pub async fn workspace_delete_impact(
    db: State<'_, Db>,
    id: i64,
) -> AppResult<workspaces::DeleteImpact> {
    db.call(move |c| workspaces::delete_impact(c, id)).await
}

/// Deletes a workspace with its tasks, notes and scripts. Folders linked to it
/// only are removed from Qorvii; the others are rescanned if it had its own
/// ignore list, so what it hid comes back.
#[tauri::command]
pub async fn workspace_delete(db: State<'_, Db>, ix: State<'_, Indexer>, id: i64) -> AppResult<()> {
    let (rescan, removed) = db
        .call(move |c| {
            let rescan = workspaces::roots_to_rescan(c, id)?;
            let removed = workspaces::delete(c, id)?;
            Ok((rescan, removed))
        })
        .await?;
    removed.iter().for_each(|r| ix.forget(*r));
    rescan
        .into_iter()
        .filter(|r| !removed.contains(r))
        .for_each(|r| ix.scan(r));
    Ok(())
}

/// Saves a workspace's own ignore list and rescans the folders linked to it.
#[tauri::command]
pub async fn workspace_set_ignore(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    id: i64,
    patterns: Vec<String>,
) -> AppResult<Workspace> {
    let (ws, rescan) = db
        .call(move |c| {
            // The folders it covered before count too: lines may have gone.
            let mut rescan = workspaces::roots_to_rescan(c, id)?;
            let ws = workspaces::set_ignore(c, id, patterns)?;
            rescan.extend(workspaces::roots_to_rescan(c, id)?);
            rescan.sort_unstable();
            rescan.dedup();
            Ok((ws, rescan))
        })
        .await?;
    rescan.into_iter().for_each(|r| ix.scan(r));
    Ok(ws)
}

/// The workspace a folder is linked to right at `rel_dir`, if any.
fn link_owner(c: &rusqlite::Connection, root_id: i64, rel_dir: &str) -> AppResult<Option<i64>> {
    use rusqlite::OptionalExtension;
    Ok(c.query_row(
        "SELECT workspace_id FROM workspace_folders WHERE root_id = ?1 AND rel_dir = ?2",
        rusqlite::params![root_id, rel_dir.trim_matches('/')],
        |r| r.get(0),
    )
    .optional()?)
}

/// Whether linking or unlinking a folder between these workspaces changes
/// what is ignored in it.
fn ignore_changes(
    c: &rusqlite::Connection,
    before: Option<i64>,
    after: Option<i64>,
) -> AppResult<bool> {
    if before == after {
        return Ok(false);
    }
    for ws in [before, after].into_iter().flatten() {
        if workspaces::has_ignore(c, ws)? {
            return Ok(true);
        }
    }
    Ok(false)
}

// Folders and the indexer. A folder is added by linking it to a workspace
// (workspace_link_folder). Removing a folder forgets its metadata only.

#[tauri::command]
pub async fn root_list(db: State<'_, Db>) -> AppResult<Vec<Root>> {
    db.call(|c| roots::list(c)).await
}

#[tauri::command]
pub async fn root_remove(db: State<'_, Db>, ix: State<'_, Indexer>, id: i64) -> AppResult<()> {
    db.call(move |c| roots::remove(c, id)).await?;
    ix.forget(id);
    Ok(())
}

#[tauri::command]
pub async fn root_set_mode(db: State<'_, Db>, id: i64, mode: Mode) -> AppResult<Root> {
    db.call(move |c| roots::set_mode(c, id, mode)).await
}

#[tauri::command]
pub async fn root_rescan(db: State<'_, Db>, ix: State<'_, Indexer>, id: i64) -> AppResult<()> {
    db.call(move |c| roots::get(c, id).map(|_| ())).await?;
    ix.scan(id);
    Ok(())
}

#[tauri::command]
pub async fn index_status(ix: State<'_, Indexer>) -> AppResult<Vec<Status>> {
    Ok(ix.statuses())
}

#[tauri::command]
pub async fn ignore_get(db: State<'_, Db>) -> AppResult<Vec<String>> {
    db.call(|c| Ok(ignore::load(c)?.patterns().to_vec())).await
}

/// Saves the ignore list and rescans every folder with it.
#[tauri::command]
pub async fn ignore_set(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    patterns: Vec<String>,
) -> AppResult<Vec<String>> {
    let saved = db
        .call(move |c| Ok(ignore::save(c, patterns)?.patterns().to_vec()))
        .await?;
    ix.scan_all();
    Ok(saved)
}

/// Adds an ignore line for one file or folder by its full path, then rescans
/// the folder it's in, which forgets its rows. Nothing on disk changes.
#[tauri::command]
pub async fn ignore_add_path(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    path: String,
) -> AppResult<Vec<String>> {
    let (saved, root_id) = db
        .call(move |c| {
            let target = std::path::PathBuf::from(path.trim());
            let containing = roots::list(c)?
                .into_iter()
                .find(|r| target.starts_with(r.path_buf()) || r.path_buf().starts_with(&target));
            let root = containing.ok_or_else(|| {
                AppError::Invalid(
                    "Only files and folders inside an added folder can be ignored".into(),
                )
            })?;
            if root.path_buf().starts_with(&target) {
                return Err(AppError::Invalid(format!(
                    "{} is a folder you added. Remove it instead.",
                    root.display_path
                )));
            }
            let list = ignore::add_path(c, &target, target.is_dir())?;
            Ok((list.patterns().to_vec(), root.id))
        })
        .await?;
    ix.scan(root_id);
    Ok(saved)
}

#[tauri::command]
pub async fn ignore_defaults() -> AppResult<Vec<String>> {
    Ok(ignore::DEFAULTS.iter().map(|s| s.to_string()).collect())
}

// Files. Labels only: nothing here changes a file on disk.

#[tauri::command]
pub async fn files_query(
    db: State<'_, Db>,
    filter: Filter,
    sort: Sort,
    offset: i64,
    limit: i64,
) -> AppResult<Page> {
    db.call(move |c| files::query(c, &filter, sort, offset, limit))
        .await
}

#[tauri::command]
pub async fn files_dirs(db: State<'_, Db>, filter: Filter) -> AppResult<Vec<files::DirCount>> {
    db.call(move |c| files::dirs(c, &filter)).await
}

#[tauri::command]
pub async fn files_facets(db: State<'_, Db>, filter: Filter) -> AppResult<Facets> {
    db.call(move |c| files::facets(c, &filter)).await
}

/// Opens the file with its default app. Only indexed files can be opened.
#[tauri::command]
pub async fn file_open(db: State<'_, Db>, id: i64) -> AppResult<()> {
    let path = db.call(move |c| files::existing_path(c, id)).await?;
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|e| AppError::Internal(format!("Couldn't open the file: {e}")))
}

/// Shows the file selected in Finder or Explorer.
#[tauri::command]
pub async fn file_reveal(db: State<'_, Db>, id: i64) -> AppResult<()> {
    let path = db.call(move |c| files::existing_path(c, id)).await?;
    tauri_plugin_opener::reveal_item_in_dir(&path)
        .map_err(|e| AppError::Internal(format!("Couldn't show the file: {e}")))
}

/// Opens a terminal in the folder the file is in.
#[tauri::command]
pub async fn file_open_terminal(db: State<'_, Db>, id: i64) -> AppResult<()> {
    let path = db.call(move |c| files::existing_path(c, id)).await?;
    let dir = std::path::Path::new(&path)
        .parent()
        .ok_or_else(|| AppError::Invalid("The file has no folder.".into()))?
        .to_path_buf();
    open_terminal_in(&dir).map_err(|e| AppError::Internal(format!("Couldn't open a terminal: {e}")))
}

#[cfg(target_os = "macos")]
fn open_terminal_in(dir: &std::path::Path) -> std::io::Result<()> {
    std::process::Command::new("open")
        .args(["-a", "Terminal"])
        .arg(dir)
        .spawn()
        .map(|_| ())
}

#[cfg(target_os = "windows")]
fn open_terminal_in(dir: &std::path::Path) -> std::io::Result<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    // Windows Terminal if it's installed, else a plain console.
    if std::process::Command::new("wt")
        .arg("-d")
        .arg(dir)
        .spawn()
        .is_ok()
    {
        return Ok(());
    }
    std::process::Command::new("cmd")
        .creation_flags(CREATE_NEW_CONSOLE)
        .current_dir(dir)
        .spawn()
        .map(|_| ())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_terminal_in(dir: &std::path::Path) -> std::io::Result<()> {
    let attempts: [(&str, &[&str]); 5] = [
        ("x-terminal-emulator", &[]),
        ("gnome-terminal", &["--working-directory"]),
        ("konsole", &["--workdir"]),
        ("xfce4-terminal", &["--working-directory"]),
        ("xterm", &[]),
    ];
    for (bin, flag) in attempts {
        let mut cmd = std::process::Command::new(bin);
        cmd.current_dir(dir);
        if let [f] = flag {
            cmd.arg(f).arg(dir);
        }
        if cmd.spawn().is_ok() {
            return Ok(());
        }
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::NotFound,
        "no terminal app found",
    ))
}

/// Opens a folder inside an added folder in Finder or Explorer.
#[tauri::command]
pub async fn folder_open(db: State<'_, Db>, root_id: i64, rel_dir: String) -> AppResult<()> {
    let path = db
        .call(move |c| files::existing_dir(c, root_id, &rel_dir))
        .await?;
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|e| AppError::Internal(format!("Couldn't open the folder: {e}")))
}

/// Shows a folder selected in its parent in Finder or Explorer.
#[tauri::command]
pub async fn folder_reveal(db: State<'_, Db>, root_id: i64, rel_dir: String) -> AppResult<()> {
    let path = db
        .call(move |c| files::existing_dir(c, root_id, &rel_dir))
        .await?;
    tauri_plugin_opener::reveal_item_in_dir(&path)
        .map_err(|e| AppError::Internal(format!("Couldn't show the folder: {e}")))
}

#[tauri::command]
pub async fn file_assign_workspace(
    db: State<'_, Db>,
    ids: Vec<i64>,
    workspace_id: Option<i64>,
) -> AppResult<usize> {
    db.call(move |c| assign::assign_files(c, &ids, workspace_id))
        .await
}

/// Links a folder inside a root to a workspace (or unlinks it with `null`)
/// and labels the files in it.
#[tauri::command]
pub async fn folder_assign_workspace(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    root_id: i64,
    rel_dir: String,
    workspace_id: Option<i64>,
) -> AppResult<usize> {
    let (n, rescan) = db
        .call(move |c| {
            let before = link_owner(c, root_id, &rel_dir)?;
            let n = assign::assign_folder(c, root_id, &rel_dir, workspace_id)?;
            Ok((n, ignore_changes(c, before, workspace_id)?))
        })
        .await?;
    if rescan {
        ix.scan(root_id);
    }
    Ok(n)
}

#[tauri::command]
pub async fn workspace_folders(db: State<'_, Db>, id: i64) -> AppResult<Vec<LinkedFolder>> {
    db.call(move |c| assign::linked_folders(c, id)).await
}

/// Links a folder picked on disk, adding it as a new folder first if it isn't
/// inside one already.
#[tauri::command]
pub async fn workspace_link_folder(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    id: i64,
    path: String,
) -> AppResult<LinkedFolder> {
    let (link, added, rescan) = db
        .call(move |c| {
            // Linking may take the folder from another workspace.
            let before = roots::list(c)?.into_iter().find_map(|r| {
                let p = roots::normalize(std::path::Path::new(path.trim())).ok()?;
                let rel = crate::indexer::scan::rel_path_of(&r.path_buf(), &p)?;
                link_owner(c, r.id, &rel).ok().flatten()
            });
            let (link, added) = assign::link_path(c, id, &path)?;
            let rescan = ignore_changes(c, before, Some(id))?;
            Ok((link, added, rescan))
        })
        .await?;
    if let Some(root_id) = added.or(rescan.then_some(link.root_id)) {
        ix.scan(root_id);
    }
    Ok(link)
}

#[tauri::command]
pub async fn workspace_unlink_folder(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    link_id: i64,
) -> AppResult<usize> {
    let (n, rescan) = db
        .call(move |c| {
            use rusqlite::OptionalExtension;
            let link: Option<(i64, i64)> = c
                .query_row(
                    "SELECT workspace_id, root_id FROM workspace_folders WHERE id = ?1",
                    [link_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let n = assign::unlink_folder(c, link_id)?;
            let rescan = match link {
                Some((ws, root)) if workspaces::has_ignore(c, ws)? => Some(root),
                _ => None,
            };
            Ok((n, rescan))
        })
        .await?;
    if let Some(root_id) = rescan {
        ix.scan(root_id);
    }
    Ok(n)
}

#[tauri::command]
pub async fn tag_add(db: State<'_, Db>, ids: Vec<i64>, name: String) -> AppResult<String> {
    db.call(move |c| tags::add(c, &ids, &name)).await
}

#[tauri::command]
pub async fn tag_remove(db: State<'_, Db>, ids: Vec<i64>, name: String) -> AppResult<()> {
    db.call(move |c| tags::remove(c, &ids, &name)).await
}

#[tauri::command]
pub async fn tag_list(db: State<'_, Db>) -> AppResult<Vec<TagCount>> {
    db.call(|c| tags::list(c)).await
}

#[tauri::command]
pub async fn pin_add(db: State<'_, Db>, file_id: i64) -> AppResult<()> {
    db.call(move |c| pins::add(c, file_id)).await
}

#[tauri::command]
pub async fn pin_remove(db: State<'_, Db>, file_id: i64) -> AppResult<()> {
    db.call(move |c| pins::remove(c, file_id)).await
}

#[tauri::command]
pub async fn pin_list(db: State<'_, Db>) -> AppResult<Vec<FileRow>> {
    db.call(|c| pins::list(c)).await
}

/// Drops missing files from Qorvii; returns how many. Nothing on disk changes.
#[tauri::command]
pub async fn file_forget(db: State<'_, Db>, ids: Vec<i64>) -> AppResult<usize> {
    db.call(move |c| files::forget(c, &ids)).await
}

/// Drops every missing file, in one folder or in all.
#[tauri::command]
pub async fn files_forget_missing(db: State<'_, Db>, root_id: Option<i64>) -> AppResult<usize> {
    db.call(move |c| files::forget_missing(c, root_id)).await
}

/// Drops every missing file a filter matches (a workspace, a folder, the
/// pinned files, a tag); returns how many.
#[tauri::command]
pub async fn files_forget_matching(db: State<'_, Db>, filter: Filter) -> AppResult<usize> {
    db.call(move |c| files::forget_matching(c, &filter)).await
}

/// Drops the missing files in one folder and below; returns how many.
#[tauri::command]
pub async fn files_forget_folder(
    db: State<'_, Db>,
    root_id: i64,
    rel_dir: String,
) -> AppResult<usize> {
    db.call(move |c| files::forget_in_dir(c, root_id, &rel_dir))
        .await
}

// Search

#[tauri::command]
pub async fn search(db: State<'_, Db>, q: String, scope: search::Scope) -> AppResult<Results> {
    db.call(move |c| search::search(c, &q, &scope)).await
}

// Tasks

#[tauri::command]
pub async fn task_list(db: State<'_, Db>) -> AppResult<Vec<Task>> {
    db.call(|c| tasks::list(c)).await
}

#[tauri::command]
pub async fn task_create(db: State<'_, Db>, input: NewTask) -> AppResult<Task> {
    db.call(move |c| tasks::create(c, input)).await
}

#[tauri::command]
pub async fn task_update(db: State<'_, Db>, id: i64, patch: TaskPatch) -> AppResult<Task> {
    db.call(move |c| tasks::update(c, id, patch)).await
}

#[tauri::command]
pub async fn task_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| tasks::delete(c, id)).await
}

#[tauri::command]
pub async fn task_clear_done(db: State<'_, Db>, workspace_id: i64) -> AppResult<usize> {
    db.call(move |c| tasks::clear_done(c, workspace_id)).await
}

#[tauri::command]
pub async fn task_reorder(
    db: State<'_, Db>,
    status: tasks::Status,
    ids: Vec<i64>,
) -> AppResult<()> {
    db.call(move |c| tasks::reorder(c, status, &ids)).await
}

// Notes

#[tauri::command]
pub async fn note_list(db: State<'_, Db>) -> AppResult<Vec<NoteSummary>> {
    db.call(|c| notes::list(c)).await
}

#[tauri::command]
pub async fn note_get(db: State<'_, Db>, id: i64) -> AppResult<Note> {
    db.call(move |c| notes::get(c, id)).await
}

#[tauri::command]
pub async fn note_create(db: State<'_, Db>, input: NewNote) -> AppResult<Note> {
    db.call(move |c| notes::create(c, input)).await
}

#[tauri::command]
pub async fn note_update(db: State<'_, Db>, id: i64, patch: NotePatch) -> AppResult<Note> {
    db.call(move |c| notes::update(c, id, patch)).await
}

#[tauri::command]
pub async fn note_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| notes::delete(c, id)).await
}

/// What a note can be exported as: text formats come as text, files with
/// their own binary format (PDF, Word) as base64.
const EXPORT_TEXT: &[&str] = &["md", "markdown", "html", "htm", "txt"];
const EXPORT_BINARY: &[&str] = &["pdf", "docx"];

fn export_path(path: String, allowed: &[&str]) -> AppResult<std::path::PathBuf> {
    let path = std::path::PathBuf::from(path);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    if !path.is_absolute() || !ext.is_some_and(|e| allowed.contains(&e.as_str())) {
        return Err(AppError::Invalid(
            "Notes can only be exported to .pdf, .docx, .md, .html or .txt files".into(),
        ));
    }
    Ok(path)
}

async fn write_export(path: std::path::PathBuf, bytes: Vec<u8>) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || std::fs::write(&path, bytes))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))??;
    Ok(())
}

/// Writes an exported note to the file the user picked in the save dialog.
/// Only the export formats' extensions are allowed, so the UI can't be made
/// to overwrite anything else.
#[tauri::command]
pub async fn note_export(path: String, contents: String) -> AppResult<()> {
    write_export(export_path(path, EXPORT_TEXT)?, contents.into_bytes()).await
}

/// Like `note_export`, for the PDF and Word files, sent as base64.
#[tauri::command]
pub async fn note_export_file(path: String, base64: String) -> AppResult<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| AppError::Invalid("The file's data was damaged on the way".into()))?;
    write_export(export_path(path, EXPORT_BINARY)?, bytes).await
}

/// Saves a copy of the whole database (workspaces, tasks, notes, folders,
/// files, tags, pins, rules, settings) to the file the user picked. Secrets
/// are in the system Keychain and are not part of it.
#[tauri::command]
pub async fn db_backup(db: State<'_, Db>, path: String) -> AppResult<()> {
    let dest = std::path::PathBuf::from(path);
    let is_db = dest
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("db"));
    if !dest.is_absolute() || !is_db {
        return Err(AppError::Invalid("A backup is saved as a .db file".into()));
    }
    let db = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || db.backup_to(&dest))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

/// What a backup file holds, shown before it is restored.
#[tauri::command]
pub async fn db_backup_inspect(path: String) -> AppResult<db::BackupInfo> {
    tauri::async_runtime::spawn_blocking(move || db::inspect_backup(std::path::Path::new(&path)))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Gets a backup ready to replace everything when Qorvii next starts. The
/// window then restarts the app. What is there now is kept beside it.
#[tauri::command]
pub async fn db_restore_stage(db: State<'_, Db>, path: String) -> AppResult<db::BackupInfo> {
    let db = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || db.stage_restore(std::path::Path::new(&path)))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

// Scripts

#[tauri::command]
pub async fn script_list(db: State<'_, Db>, workspace_id: Option<i64>) -> AppResult<Vec<Script>> {
    db.call(move |c| scripts::list(c, workspace_id)).await
}

#[tauri::command]
pub async fn script_runs(db: State<'_, Db>, id: i64) -> AppResult<Vec<RunSummary>> {
    db.call(move |c| scripts::runs(c, id, 10)).await
}

/// A finished run's saved output. Lines starting `[stderr] ` came on stderr.
#[tauri::command]
pub async fn script_run_log(db: State<'_, Db>, run_id: i64) -> AppResult<String> {
    db.call(move |c| runner::read_log(c, run_id)).await
}

/// Stops offering a script (its file stays where it is and stays indexed).
#[tauri::command]
pub async fn script_ignore(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| scripts::ignore(c, id)).await
}

#[tauri::command]
pub async fn script_ignored(
    db: State<'_, Db>,
    workspace_id: i64,
) -> AppResult<Vec<scripts::IgnoredScript>> {
    db.call(move |c| scripts::ignored(c, workspace_id)).await
}

/// Offers an ignored script again.
#[tauri::command]
pub async fn script_unignore(db: State<'_, Db>, root_id: i64, rel_path: String) -> AppResult<()> {
    db.call(move |c| scripts::unignore(c, root_id, &rel_path))
        .await
}

/// The text of one file of a script, to show it before running.
#[tauri::command]
pub async fn script_source(db: State<'_, Db>, file_id: i64) -> AppResult<scripts::Source> {
    db.call(move |c| scripts::source(c, file_id)).await
}

/// Saves what the person typed into a script's file.
#[tauri::command]
pub async fn script_save_source(db: State<'_, Db>, file_id: i64, text: String) -> AppResult<()> {
    db.call(move |c| scripts::save_source(c, file_id, &text))
        .await
}

/// Starts a script. Output and the exit arrive on `on_event`.
#[tauri::command]
pub async fn script_run(
    runner: State<'_, Runner>,
    id: i64,
    values: std::collections::HashMap<String, String>,
    on_event: tauri::ipc::Channel<RunEvent>,
) -> AppResult<i64> {
    let runner = runner.inner().clone();
    tauri::async_runtime::spawn_blocking(move || runner.start(id, values, on_event)).await?
}

#[tauri::command]
pub async fn script_stop(runner: State<'_, Runner>, run_id: i64) -> AppResult<()> {
    runner.stop(run_id)
}

#[tauri::command]
pub async fn script_active(runner: State<'_, Runner>) -> AppResult<Vec<ActiveRun>> {
    Ok(runner.active())
}

#[tauri::command]
pub async fn script_folder_list(db: State<'_, Db>) -> AppResult<Vec<ScriptFolder>> {
    db.call(|c| scripts::folders(c)).await
}

/// Uses a folder picked on disk for scripts, adding it as a folder first if
/// it isn't inside one.
#[tauri::command]
pub async fn script_folder_add(
    db: State<'_, Db>,
    ix: State<'_, Indexer>,
    path: String,
    workspace_id: i64,
) -> AppResult<ScriptFolder> {
    let (folder, added) = db
        .call(move |c| scripts::add_folder(c, &path, workspace_id))
        .await?;
    if let Some(root_id) = added {
        ix.scan(root_id);
    }
    Ok(folder)
}

#[tauri::command]
pub async fn script_folder_remove(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| scripts::remove_folder(c, id)).await
}

/// Reads script headers again.
#[tauri::command]
pub async fn script_refresh(db: State<'_, Db>) -> AppResult<SyncStats> {
    db.call(scripts::sync).await
}

#[tauri::command]
pub async fn command_create(db: State<'_, Db>, input: CommandInput) -> AppResult<Script> {
    db.call(move |c| scripts::create_command(c, input)).await
}

#[tauri::command]
pub async fn command_update(db: State<'_, Db>, id: i64, input: CommandInput) -> AppResult<Script> {
    db.call(move |c| scripts::update_command(c, id, input))
        .await
}

#[tauri::command]
pub async fn command_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| scripts::delete_command(c, id)).await
}

#[derive(Serialize)]
pub struct SecretStatus {
    name: String,
    set: bool,
}

/// Whether each of a script's secrets has a value. Never the values.
#[tauri::command]
pub async fn secret_status(
    db: State<'_, Db>,
    runner: State<'_, Runner>,
    script_id: i64,
) -> AppResult<Vec<SecretStatus>> {
    let script = db.call(move |c| scripts::get(c, script_id)).await?;
    let store = std::sync::Arc::clone(runner.secrets());
    tauri::async_runtime::spawn_blocking(move || {
        script
            .secrets
            .iter()
            .map(|name| {
                let set = store
                    .get(&secrets::account(script.workspace_id, name))?
                    .is_some();
                Ok(SecretStatus {
                    name: name.clone(),
                    set,
                })
            })
            .collect()
    })
    .await?
}

async fn secret_account(db: &Db, script_id: i64, name: &str) -> AppResult<String> {
    let script = db.call(move |c| scripts::get(c, script_id)).await?;
    let name = name.trim().to_ascii_uppercase();
    if !script.secrets.contains(&name) {
        return Err(AppError::Invalid(format!(
            "{} doesn't use a secret called {name}",
            script.name
        )));
    }
    Ok(secrets::account(script.workspace_id, &name))
}

/// Saves a secret in the system keychain, for every script in the same
/// workspace that uses this name.
#[tauri::command]
pub async fn secret_set(
    db: State<'_, Db>,
    runner: State<'_, Runner>,
    script_id: i64,
    name: String,
    value: String,
) -> AppResult<()> {
    secrets::clean_value(&value)?;
    let account = secret_account(&db, script_id, &name).await?;
    let store = std::sync::Arc::clone(runner.secrets());
    tauri::async_runtime::spawn_blocking(move || store.set(&account, &value)).await?
}

#[tauri::command]
pub async fn secret_delete(
    db: State<'_, Db>,
    runner: State<'_, Runner>,
    script_id: i64,
    name: String,
) -> AppResult<()> {
    let account = secret_account(&db, script_id, &name).await?;
    let store = std::sync::Arc::clone(runner.secrets());
    tauri::async_runtime::spawn_blocking(move || store.delete(&account)).await?
}

// Organizer

#[tauri::command]
pub async fn rule_list(db: State<'_, Db>) -> AppResult<Vec<Rule>> {
    db.call(|c| organizer::rules::list(c)).await
}

#[tauri::command]
pub async fn rule_create(db: State<'_, Db>, input: RuleInput) -> AppResult<Rule> {
    db.call(move |c| organizer::rules::create(c, input)).await
}

#[tauri::command]
pub async fn rule_update(db: State<'_, Db>, id: i64, input: RuleInput) -> AppResult<Rule> {
    db.call(move |c| organizer::rules::update(c, id, input))
        .await
}

#[tauri::command]
pub async fn rule_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| organizer::rules::delete(c, id)).await
}

#[tauri::command]
pub async fn template_list(db: State<'_, Db>) -> AppResult<Vec<SavedTemplate>> {
    db.call(|c| organizer::templates::list(c)).await
}

#[tauri::command]
pub async fn template_create(db: State<'_, Db>, input: TemplateInput) -> AppResult<SavedTemplate> {
    db.call(move |c| organizer::templates::create(c, input))
        .await
}

#[tauri::command]
pub async fn template_update(
    db: State<'_, Db>,
    id: i64,
    input: TemplateInput,
) -> AppResult<SavedTemplate> {
    db.call(move |c| organizer::templates::update(c, id, input))
        .await
}

#[tauri::command]
pub async fn template_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    db.call(move |c| organizer::templates::delete(c, id)).await
}

/// The saved template, or the default one.
#[tauri::command]
pub async fn organize_template(db: State<'_, Db>) -> AppResult<String> {
    db.call(|c| organizer::saved_template(c)).await
}

/// Where each file would go. Nothing on disk changes.
#[tauri::command]
pub async fn organize_plan(
    db: State<'_, Db>,
    scope: organizer::Scope,
    template: Option<String>,
) -> AppResult<Plan> {
    db.call(move |c| organizer::plan_for(c, scope, template.as_deref()))
        .await
}

/// Moves the chosen files and saves the template for next time.
#[tauri::command]
pub async fn organize_apply(
    db: State<'_, Db>,
    items: Vec<PlanItem>,
    template: String,
) -> AppResult<ApplyReport> {
    let template = organizer::Template::parse(&template)?;
    db.call(move |c| organizer::apply(c, &items, &template))
        .await
}

#[tauri::command]
pub async fn organize_batches(db: State<'_, Db>, root_id: Option<i64>) -> AppResult<Vec<Batch>> {
    db.call(move |c| organizer::batches(c, root_id)).await
}

#[tauri::command]
pub async fn organize_undo(db: State<'_, Db>, batch_id: i64) -> AppResult<UndoReport> {
    db.call(move |c| organizer::undo(c, batch_id)).await
}

// Settings

#[tauri::command]
pub async fn sync_status(db: State<'_, Db>) -> AppResult<sync::Status> {
    db.call(|c| sync::status(c)).await
}

/// Picks the sync folder (`None` turns sync off), then syncs at once.
#[tauri::command]
pub async fn sync_set_folder(db: State<'_, Db>, path: Option<String>) -> AppResult<sync::Status> {
    db.call(move |c| sync::set_folder(c, path.as_deref()))
        .await?;
    sync_now(db.clone()).await?;
    db.call(|c| sync::status(c)).await
}

/// Syncs now. Another device's changes refresh the window like any outside change.
#[tauri::command]
pub async fn sync_now(db: State<'_, Db>) -> AppResult<Option<sync::Report>> {
    let db = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || sync::once(&db).transpose())
        .await
        .map_err(AppError::from)?
}

#[tauri::command]
pub async fn settings_get(db: State<'_, Db>) -> AppResult<Settings> {
    db.call(|c| settings::get(c)).await
}

/// Saves settings. A new global shortcut is registered first, so one that
/// another app holds is refused and the old one stays.
#[tauri::command]
pub async fn settings_set(
    app: tauri::AppHandle,
    db: State<'_, Db>,
    patch: SettingsPatch,
) -> AppResult<Settings> {
    #[cfg(desktop)]
    if let Some(s) = &patch.global_shortcut {
        let wanted = settings::clean_shortcut(s)?;
        let current = db.call(|c| settings::shortcut(c)).await?;
        if wanted != current
            && let Err(e) = crate::shortcut::apply(&app, &wanted)
        {
            let _ = crate::shortcut::apply(&app, &current);
            return Err(e);
        }
    }
    #[cfg(not(desktop))]
    let _ = &app;
    db.call(move |c| settings::set(c, &patch)).await
}
