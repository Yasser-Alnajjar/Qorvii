//! Tauri commands the UI calls through `invoke`.
//!
//! Every command is `async`, returns `AppResult<T>`, and does its DB or disk
//! work through `Db::call`, which runs on a blocking thread.

use serde::Serialize;
use tauri::State;

use crate::db::{self, Db};
use crate::error::AppResult;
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
