//! Tauri commands the UI calls through `invoke`.

use serde::Serialize;
use tauri::State;

use crate::db::{self, Db};

#[derive(Serialize)]
pub struct AppInfo {
    version: String,
    db_path: String,
    schema_version: u32,
}

#[tauri::command]
pub fn app_info(app: tauri::AppHandle, db: State<'_, Db>) -> Result<AppInfo, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        db_path: db.path.display().to_string(),
        schema_version: db::schema_version(&conn).map_err(|e| e.to_string())?,
    })
}
