//! Tauri commands the UI calls through `invoke`.
//!
//! Every command is `async`, returns `AppResult<T>`, and does its DB or disk
//! work through `Db::call`, which runs on a blocking thread.

use serde::Serialize;
use tauri::State;

use crate::db::{self, Db};
use crate::error::AppResult;
use crate::indexer::roots::{self, Mode, Root};
use crate::indexer::{Indexer, Status, ignore};
use crate::workspaces::{self, NewWorkspace, Workspace, WorkspacePatch};

#[derive(Serialize)]
pub struct AppInfo {
    version: String,
    db_path: String,
    schema_version: u32,
}

#[tauri::command]
pub async fn app_info(app: tauri::AppHandle, db: State<'_, Db>) -> AppResult<AppInfo> {
    let schema_version = db.call(|c| Ok(db::schema_version(c)?)).await?;
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        db_path: db.path().display().to_string(),
        schema_version,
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
pub async fn workspace_archive(db: State<'_, Db>, id: i64) -> AppResult<Workspace> {
    db.call(move |c| workspaces::set_archived(c, id, true))
        .await
}

#[tauri::command]
pub async fn workspace_unarchive(db: State<'_, Db>, id: i64) -> AppResult<Workspace> {
    db.call(move |c| workspaces::set_archived(c, id, false))
        .await
}

// Folders and the indexer. Removing a folder forgets its metadata only.

#[tauri::command]
pub async fn root_list(db: State<'_, Db>) -> AppResult<Vec<Root>> {
    db.call(|c| roots::list(c)).await
}

#[tauri::command]
pub async fn root_add(db: State<'_, Db>, ix: State<'_, Indexer>, path: String) -> AppResult<Root> {
    let root = db.call(move |c| roots::add(c, &path)).await?;
    ix.scan(root.id);
    Ok(root)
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

#[tauri::command]
pub async fn ignore_defaults() -> AppResult<Vec<String>> {
    Ok(ignore::DEFAULTS.iter().map(|s| s.to_string()).collect())
}
