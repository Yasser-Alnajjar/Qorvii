//! Tauri commands the UI calls through `invoke`.
//!
//! Every command is `async`, returns `AppResult<T>`, and does its DB or disk
//! work through `Db::call`, which runs on a blocking thread.

use serde::Serialize;
use tauri::State;

use crate::db::{self, Db};
use crate::error::AppResult;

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
