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
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db = db::Db::open(&dir)?;
            app.manage(indexer::Indexer::start(db.clone(), app.handle().clone()));
            app.manage(db);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::workspace_list,
            commands::workspace_create,
            commands::workspace_update,
            commands::workspace_archive,
            commands::workspace_unarchive,
            commands::root_list,
            commands::root_add,
            commands::root_remove,
            commands::root_set_mode,
            commands::root_rescan,
            commands::index_status,
            commands::ignore_get,
            commands::ignore_set,
            commands::ignore_defaults,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Qorvii");
}
