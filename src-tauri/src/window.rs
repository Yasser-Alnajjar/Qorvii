//! The main window's size. The first time, it takes most of the screen it
//! opens on, centred, whatever the laptop. After that it opens as it was left
//! (size, place, maximised), which the window-state plugin keeps, but never
//! larger than the screen it opens on now.

use tauri::{LogicalPosition, LogicalSize, Manager, WebviewWindow};
use tauri_plugin_window_state::{DEFAULT_FILENAME, StateFlags};

/// Share of the screen's free area a first window takes.
const SHARE_W: f64 = 0.86;
const SHARE_H: f64 = 0.88;
/// The smallest window the layout is made for (tauri.conf.json says the same).
const MIN_W: f64 = 900.0;
const MIN_H: f64 = 600.0;

/// What the window-state plugin keeps between launches. Visibility isn't:
/// the window starts hidden and is shown once it has its size.
pub fn flags() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// A first window's size for a screen's free area, in logical pixels.
pub fn first_size(area_w: f64, area_h: f64) -> (f64, f64) {
    let w = (area_w * SHARE_W).max(MIN_W).min(area_w);
    let h = (area_h * SHARE_H).max(MIN_H).min(area_h);
    (w.round(), h.round())
}

/// Sizes the window for this screen, then shows it.
pub fn fit_and_show(window: &WebviewWindow) -> tauri::Result<()> {
    let saved = window
        .app_handle()
        .path()
        .app_config_dir()
        .map(|d| d.join(DEFAULT_FILENAME).is_file())
        .unwrap_or(false);
    let monitor = window.current_monitor()?.or(window.primary_monitor()?);
    if let Some(m) = monitor {
        let scale = m.scale_factor();
        let area = m.work_area();
        let (aw, ah) = (
            area.size.width as f64 / scale,
            area.size.height as f64 / scale,
        );
        let (ax, ay) = (
            area.position.x as f64 / scale,
            area.position.y as f64 / scale,
        );
        let now = window.inner_size()?.to_logical::<f64>(scale);
        let too_big = now.width > aw || now.height > ah;
        if !saved || too_big {
            let (w, h) = if saved {
                (now.width.min(aw), now.height.min(ah))
            } else {
                first_size(aw, ah)
            };
            window.set_size(LogicalSize::new(w, h))?;
            window.set_position(LogicalPosition::new(
                ax + (aw - w) / 2.0,
                ay + (ah - h) / 2.0,
            ))?;
        }
    }
    window.show()?;
    window.set_focus()
}

#[cfg(test)]
mod tests {
    use super::first_size;

    #[test]
    fn a_first_window_takes_most_of_any_laptop_screen() {
        // 13" MacBook Air at its default scale.
        assert_eq!(first_size(1470.0, 919.0), (1264.0, 809.0));
        // A 1366×768 Windows laptop, taskbar taken off.
        assert_eq!(first_size(1366.0, 728.0), (1175.0, 641.0));
        // A big external screen.
        assert_eq!(first_size(2560.0, 1415.0), (2202.0, 1245.0));
        // Smaller than the layout's minimum: the whole screen, no more.
        assert_eq!(first_size(1024.0, 600.0), (900.0, 600.0));
        assert_eq!(first_size(800.0, 560.0), (800.0, 560.0));
    }
}
