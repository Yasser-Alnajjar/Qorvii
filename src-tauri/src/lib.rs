mod commands;
mod db;
mod error;
mod indexer;
mod organizer;
mod scripts;
mod workspaces;

use tauri::Manager;

pub use error::{AppError, AppResult};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            app.manage(db::Db::open(&dir)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::workspace_list,
            commands::workspace_create,
            commands::workspace_update,
            commands::workspace_archive,
            commands::workspace_unarchive,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Qorvii");
}
