//! App settings kept in the `settings` table. Theme and accent live in the
//! web view's storage instead: they are needed before the first paint.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::scripts::runner::{DEFAULT_TIMEOUT_SECS, SETTING_TIMEOUT};

pub const MISSING_DAYS_KEY: &str = "missing_days";
pub const DEFAULT_MISSING_DAYS: i64 = 30;
pub const SHORTCUT_KEY: &str = "global_shortcut";
pub const DEFAULT_SHORTCUT: &str = "CommandOrControl+Shift+K";
/// Whether the getting-started tour has been shown, and whether it was finished.
/// Kept with the data, not in the web view, so an empty database starts fresh
/// and a restored backup doesn't show the tour again.
pub const TOUR_SEEN_KEY: &str = "tour_seen";
pub const TOUR_DONE_KEY: &str = "tour_done";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Settings {
    /// Days a missing file's row (with its tags and workspace) is kept.
    pub missing_days: i64,
    /// 0 means no limit.
    pub script_timeout_secs: i64,
    /// Opens search from any app. Empty when turned off.
    pub global_shortcut: String,
    pub tour_seen: bool,
    pub tour_done: bool,
}

/// Only the fields that are present change.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SettingsPatch {
    pub missing_days: Option<i64>,
    pub script_timeout_secs: Option<i64>,
    pub global_shortcut: Option<String>,
    pub tour_seen: Option<bool>,
    pub tour_done: Option<bool>,
}

pub fn read(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
            r.get::<_, String>(0)
        })
        .optional()?)
}

pub fn write(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

fn number(conn: &Connection, key: &str, default: i64) -> AppResult<i64> {
    Ok(read(conn, key)?
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default))
}

fn flag(conn: &Connection, key: &str) -> AppResult<bool> {
    Ok(read(conn, key)?.is_some_and(|v| v == "1"))
}

pub fn missing_days(conn: &Connection) -> AppResult<i64> {
    Ok(number(conn, MISSING_DAYS_KEY, DEFAULT_MISSING_DAYS)?.clamp(1, 3650))
}

pub fn shortcut(conn: &Connection) -> AppResult<String> {
    Ok(read(conn, SHORTCUT_KEY)?.unwrap_or_else(|| DEFAULT_SHORTCUT.to_string()))
}

pub fn get(conn: &Connection) -> AppResult<Settings> {
    Ok(Settings {
        missing_days: missing_days(conn)?,
        script_timeout_secs: number(conn, SETTING_TIMEOUT, DEFAULT_TIMEOUT_SECS as i64)?.max(0),
        global_shortcut: shortcut(conn)?,
        tour_seen: flag(conn, TOUR_SEEN_KEY)?,
        tour_done: flag(conn, TOUR_DONE_KEY)?,
    })
}

/// Checks and saves. The shortcut is only checked for shape here; the
/// caller registers it and reports a clash with another app.
pub fn set(conn: &Connection, patch: &SettingsPatch) -> AppResult<Settings> {
    if let Some(d) = patch.missing_days {
        if !(1..=3650).contains(&d) {
            return Err(AppError::Invalid(
                "Keep missing files between 1 and 3650 days".into(),
            ));
        }
        write(conn, MISSING_DAYS_KEY, &d.to_string())?;
    }
    if let Some(s) = patch.script_timeout_secs {
        if !(0..=7 * 24 * 3600).contains(&s) {
            return Err(AppError::Invalid(
                "The script time limit is at most 7 days".into(),
            ));
        }
        write(conn, SETTING_TIMEOUT, &s.to_string())?;
    }
    if let Some(s) = &patch.global_shortcut {
        write(conn, SHORTCUT_KEY, &clean_shortcut(s)?)?;
    }
    for (key, value) in [
        (TOUR_SEEN_KEY, patch.tour_seen),
        (TOUR_DONE_KEY, patch.tour_done),
    ] {
        if let Some(v) = value {
            write(conn, key, if v { "1" } else { "0" })?;
        }
    }
    get(conn)
}

/// `CommandOrControl+Shift+K` style: modifiers, then one key.
pub fn clean_shortcut(s: &str) -> AppResult<String> {
    let s = s.trim();
    if s.is_empty() {
        return Ok(String::new());
    }
    let parts: Vec<&str> = s.split('+').map(str::trim).collect();
    if parts.iter().any(|p| p.is_empty()) || parts.len() < 2 {
        return Err(AppError::Invalid(
            "A shortcut needs at least one modifier and a key, like CommandOrControl+Shift+K"
                .into(),
        ));
    }
    const MODS: [&str; 8] = [
        "CommandOrControl",
        "CmdOrCtrl",
        "Command",
        "Cmd",
        "Control",
        "Ctrl",
        "Shift",
        "Alt",
    ];
    let (key, mods) = parts.split_last().expect("two parts or more");
    if mods
        .iter()
        .any(|m| !MODS.iter().any(|x| x.eq_ignore_ascii_case(m)))
    {
        return Err(AppError::Invalid(format!("“{s}” has an unknown modifier")));
    }
    if MODS.iter().any(|x| x.eq_ignore_ascii_case(key)) {
        return Err(AppError::Invalid(
            "End the shortcut with a key, not a modifier".into(),
        ));
    }
    Ok(parts.join("+"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    #[test]
    fn defaults_then_saved_values() {
        let db = Db::open_in_memory().unwrap();
        let s = db.blocking(|c| get(c)).unwrap();
        assert_eq!(s.missing_days, 30);
        assert_eq!(s.script_timeout_secs, 1800);
        assert_eq!(s.global_shortcut, DEFAULT_SHORTCUT);

        let s = db
            .blocking(|c| {
                set(
                    c,
                    &SettingsPatch {
                        missing_days: Some(7),
                        script_timeout_secs: Some(0),
                        global_shortcut: Some(" Alt + Space ".into()),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        assert_eq!(s.missing_days, 7);
        assert_eq!(s.script_timeout_secs, 0);
        assert_eq!(s.global_shortcut, "Alt+Space");
        // The runner reads the same key.
        let t = db.blocking(|c| crate::scripts::runner::timeout(c)).unwrap();
        assert_eq!(t, None);
    }

    #[test]
    fn bad_values_are_refused() {
        let db = Db::open_in_memory().unwrap();
        for patch in [
            SettingsPatch {
                missing_days: Some(0),
                ..Default::default()
            },
            SettingsPatch {
                script_timeout_secs: Some(-1),
                ..Default::default()
            },
            SettingsPatch {
                global_shortcut: Some("K".into()),
                ..Default::default()
            },
            SettingsPatch {
                global_shortcut: Some("Shift+Alt".into()),
                ..Default::default()
            },
            SettingsPatch {
                global_shortcut: Some("Hyper+K".into()),
                ..Default::default()
            },
        ] {
            assert!(db.blocking(|c| set(c, &patch)).is_err(), "{patch:?}");
        }
        // Empty turns the shortcut off.
        let s = db
            .blocking(|c| {
                set(
                    c,
                    &SettingsPatch {
                        global_shortcut: Some(String::new()),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        assert_eq!(s.global_shortcut, "");
    }

    #[test]
    fn missing_files_are_purged_after_the_set_days() {
        let db = Db::open_in_memory().unwrap();
        let dir = tempfile::tempdir().unwrap();
        db.blocking(|c| {
            let root = crate::indexer::roots::add(c, dir.path().to_str().unwrap())?;
            c.execute(
                "INSERT INTO files (root_id, rel_path, name, missing_since) VALUES
                   (?1, 'old.txt', 'old.txt', datetime('now', '-10 days')),
                   (?1, 'new.txt', 'new.txt', datetime('now', '-2 days'))",
                [root.id],
            )?;
            set(
                c,
                &SettingsPatch {
                    missing_days: Some(5),
                    ..Default::default()
                },
            )?;
            assert_eq!(crate::indexer::scan::purge_missing(c, root.id)?, 1);
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn the_tour_flags_live_in_the_database() {
        let db = Db::open_in_memory().unwrap();
        let s = db.blocking(|c| get(c)).unwrap();
        assert!(!s.tour_seen && !s.tour_done);
        let s = db
            .blocking(|c| {
                set(
                    c,
                    &SettingsPatch {
                        tour_seen: Some(true),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        assert!(s.tour_seen && !s.tour_done);
        let s = db
            .blocking(|c| {
                set(
                    c,
                    &SettingsPatch {
                        tour_done: Some(true),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        assert!(s.tour_seen && s.tour_done);
    }
}
