mod commands;
mod db;
mod error;
mod files;
mod indexer;
pub mod mcp;
mod notes;
mod organizer;
mod scripts;
mod search;
mod settings;
#[cfg(desktop)]
mod shortcut;
mod sync;
mod tasks;
#[cfg(desktop)]
mod window;
mod workspaces;

use tauri::Manager;

pub use error::{AppError, AppResult};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(shortcut::plugin())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(window::flags())
                .build(),
        );
    builder
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            // A backup the person chose to restore is applied before anything reads the database.
            if let Err(e) = db::apply_pending_restore(&dir) {
                eprintln!("Restoring the backup failed: {e}");
            }
            let db = db::Db::open(&dir)?;
            db.blocking(|c| scripts::runner::mark_interrupted(c))?;
            // Picks up scripts in folders indexed before every folder counted
            // for scripts; only new or changed files are read from disk.
            if let Err(e) = db.blocking(scripts::sync) {
                eprintln!("Registering scripts failed: {e}");
            }
            let runner = scripts::runner::Runner::new(
                db.clone(),
                std::sync::Arc::new(scripts::secrets::OsKeyring),
                dir.join("logs"),
            );
            runner.warm_up();
            app.manage(runner);
            app.manage(indexer::Indexer::start(db.clone(), app.handle().clone()));
            #[cfg(desktop)]
            if let Some(main) = app.get_webview_window("main") {
                // Starts hidden (tauri.conf.json) so it never shows at the wrong size.
                if let Err(e) = window::fit_and_show(&main) {
                    eprintln!("Sizing the window failed: {e}");
                    let _ = main.show();
                }
            }
            #[cfg(desktop)]
            {
                let keys = db.blocking(|c| settings::shortcut(c))?;
                // Another app may hold it; the app still starts, and
                // Settings says so when it's changed.
                if let Err(e) = shortcut::apply(app.handle(), &keys) {
                    eprintln!("Global shortcut unavailable: {e}");
                }
            }
            let watcher_db = db.clone();
            let watcher_app = app.handle().clone();
            std::thread::spawn(move || db::watch_external_changes(watcher_db, watcher_app));
            let sync_db = db.clone();
            let sync_app = app.handle().clone();
            std::thread::spawn(move || sync::background(sync_db, sync_app));
            app.manage(db);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::mcp_status,
            commands::workspace_list,
            commands::workspace_create,
            commands::workspace_update,
            commands::workspace_set_template,
            commands::template_list,
            commands::template_create,
            commands::template_update,
            commands::template_delete,
            commands::workspace_archive,
            commands::workspace_unarchive,
            commands::workspace_delete,
            commands::workspace_delete_impact,
            commands::workspace_set_ignore,
            commands::root_list,
            commands::root_remove,
            commands::root_set_mode,
            commands::root_rescan,
            commands::index_status,
            commands::ignore_get,
            commands::ignore_set,
            commands::ignore_defaults,
            commands::ignore_add_path,
            commands::files_query,
            commands::files_facets,
            commands::files_dirs,
            commands::file_open,
            commands::file_reveal,
            commands::file_open_terminal,
            commands::folder_open,
            commands::folder_reveal,
            commands::file_assign_workspace,
            commands::folder_assign_workspace,
            commands::workspace_folders,
            commands::workspace_link_folder,
            commands::workspace_unlink_folder,
            commands::tag_add,
            commands::tag_remove,
            commands::tag_list,
            commands::pin_add,
            commands::pin_remove,
            commands::pin_list,
            commands::file_forget,
            commands::files_forget_missing,
            commands::files_forget_folder,
            commands::files_forget_matching,
            commands::search,
            commands::task_list,
            commands::task_create,
            commands::task_update,
            commands::task_delete,
            commands::task_clear_done,
            commands::task_reorder,
            commands::note_list,
            commands::note_get,
            commands::note_create,
            commands::note_update,
            commands::note_delete,
            commands::note_export,
            commands::note_export_file,
            commands::db_backup,
            commands::db_backup_inspect,
            commands::db_restore_stage,
            commands::script_list,
            commands::script_runs,
            commands::script_run_log,
            commands::script_source,
            commands::script_save_source,
            commands::script_ignore,
            commands::script_ignored,
            commands::script_unignore,
            commands::script_run,
            commands::script_stop,
            commands::script_active,
            commands::script_folder_list,
            commands::script_folder_add,
            commands::script_folder_remove,
            commands::script_refresh,
            commands::command_create,
            commands::command_update,
            commands::command_delete,
            commands::secret_status,
            commands::secret_set,
            commands::secret_delete,
            commands::rule_list,
            commands::rule_create,
            commands::rule_update,
            commands::rule_delete,
            commands::organize_template,
            commands::organize_plan,
            commands::organize_apply,
            commands::organize_batches,
            commands::organize_undo,
            commands::settings_get,
            commands::sync_status,
            commands::sync_set_folder,
            commands::sync_now,
            commands::settings_set,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Qorvii")
        .run(|app, event| {
            // Scripts still running end with the app.
            if let tauri::RunEvent::Exit = event {
                app.state::<scripts::runner::Runner>().stop_all();
            }
        });
}
