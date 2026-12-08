//! The global shortcut that brings Qorvii forward with search open.

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::error::{AppError, AppResult};

pub const OPEN_SEARCH_EVENT: &str = "app://open-search";

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                bring_forward(app);
            }
        })
        .build()
}

fn bring_forward(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    let _ = app.emit(OPEN_SEARCH_EVENT, ());
}

/// Replaces the registered shortcut. Empty turns it off.
pub fn apply(app: &AppHandle, shortcut: &str) -> AppResult<()> {
    let gs = app.global_shortcut();
    gs.unregister_all()
        .map_err(|e| AppError::Internal(e.to_string()))?;
    if shortcut.is_empty() {
        return Ok(());
    }
    gs.register(shortcut).map_err(|e| {
        AppError::Conflict(format!(
            "Couldn't use {shortcut}: another app may already use it ({e})"
        ))
    })
}
