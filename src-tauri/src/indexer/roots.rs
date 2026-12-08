//! Roots: the folders the user granted. Metadata only: removing a root
//! forgets its files and never touches the disk.

use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;

use super::identity;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    IndexOnly,
    Managed,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Mode::IndexOnly => "index_only",
            Mode::Managed => "managed",
        }
    }

    fn parse(s: &str) -> Self {
        if s == "managed" {
            Mode::Managed
        } else {
            Mode::IndexOnly
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Root {
    pub id: i64,
    pub path: String,
    /// The path with the home folder shown as `~`.
    pub display_path: String,
    /// The folder's own name.
    pub name: String,
    pub mode: Mode,
    pub online: bool,
    pub added_at: String,
    pub last_scan_at: Option<String>,
    pub file_count: i64,
    pub missing_count: i64,
    pub total_size: i64,
    /// The workspace the whole folder is linked to, if any.
    pub workspace_id: Option<i64>,
}

impl Root {
    pub fn path_buf(&self) -> PathBuf {
        PathBuf::from(&self.path)
    }
}

const SELECT: &str = "
    SELECT r.id, r.path, r.mode, r.online, r.added_at, r.last_scan_at,
           (SELECT count(*) FROM files f WHERE f.root_id = r.id AND f.missing_since IS NULL),
           (SELECT count(*) FROM files f WHERE f.root_id = r.id AND f.missing_since IS NOT NULL),
           (SELECT coalesce(sum(size), 0) FROM files f
             WHERE f.root_id = r.id AND f.missing_since IS NULL),
           (SELECT wf.workspace_id FROM workspace_folders wf
             WHERE wf.root_id = r.id AND wf.rel_dir = '')
    FROM roots r";

fn from_row(r: &Row) -> rusqlite::Result<Root> {
    let path: String = r.get(1)?;
    let mode: String = r.get(2)?;
    Ok(Root {
        id: r.get(0)?,
        display_path: display_path(&path),
        name: Path::new(&path)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.clone()),
        path,
        mode: Mode::parse(&mode),
        online: r.get::<_, i64>(3)? != 0,
        added_at: r.get(4)?,
        last_scan_at: r.get(5)?,
        file_count: r.get(6)?,
        missing_count: r.get(7)?,
        total_size: r.get(8)?,
        workspace_id: r.get(9)?,
    })
}

/// Sorted by path, which keeps a folder next to its siblings.
pub fn list(conn: &Connection) -> AppResult<Vec<Root>> {
    let mut stmt = conn.prepare(&format!("{SELECT} ORDER BY r.path COLLATE NOCASE"))?;
    let rows = stmt.query_map([], from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Root> {
    conn.query_row(&format!("{SELECT} WHERE r.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Folder {id} not found")))
}

pub fn exists(conn: &Connection, id: i64) -> AppResult<bool> {
    Ok(conn
        .query_row("SELECT 1 FROM roots WHERE id = ?1", [id], |_| Ok(()))
        .optional()?
        .is_some())
}

/// Adds a folder in `index_only` mode. The folder must exist, and must not
/// be inside, or contain, a folder that is already added.
pub fn add(conn: &mut Connection, path: &str) -> AppResult<Root> {
    let path = normalize(Path::new(path.trim()))?;
    let path_str = path
        .to_str()
        .ok_or_else(|| AppError::Invalid("The folder's path isn't valid text".into()))?
        .to_string();

    let tx = conn.transaction()?;
    {
        let mut stmt = tx.prepare("SELECT path FROM roots")?;
        let existing = stmt.query_map([], |r| r.get::<_, String>(0))?;
        for other in existing {
            let other = other?;
            let other_path = Path::new(&other);
            if other_path == path {
                return Err(AppError::Conflict(format!(
                    "{} is already added",
                    display_path(&other)
                )));
            }
            if path.starts_with(other_path) {
                return Err(AppError::Conflict(format!(
                    "This folder is inside {}, which is already added",
                    display_path(&other)
                )));
            }
            if other_path.starts_with(&path) {
                return Err(AppError::Conflict(format!(
                    "This folder contains {}, which is already added. Remove that one first.",
                    display_path(&other)
                )));
            }
        }
    }
    tx.execute(
        "INSERT INTO roots (path, mode, volume_id, online) VALUES (?1, 'index_only', ?2, 1)",
        params![path_str, identity::volume_id(&path)],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get(conn, id)
}

/// Forgets a folder and everything indexed in it. Nothing on disk changes.
pub fn remove(conn: &mut Connection, id: i64) -> AppResult<()> {
    let n = conn.execute("DELETE FROM roots WHERE id = ?1", [id])?;
    if n == 0 {
        return Err(AppError::NotFound(format!("Folder {id} not found")));
    }
    Ok(())
}

pub fn set_mode(conn: &mut Connection, id: i64, mode: Mode) -> AppResult<Root> {
    let n = conn.execute(
        "UPDATE roots SET mode = ?1 WHERE id = ?2",
        params![mode.as_str(), id],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("Folder {id} not found")));
    }
    get(conn, id)
}

pub fn set_online(conn: &Connection, id: i64, online: bool) -> AppResult<()> {
    conn.execute(
        "UPDATE roots SET online = ?1 WHERE id = ?2",
        params![online as i64, id],
    )?;
    Ok(())
}

pub fn mark_scanned(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE roots SET last_scan_at = datetime('now') WHERE id = ?1",
        [id],
    )?;
    Ok(())
}

/// Whether the folder is there right now: an unplugged disk makes it vanish.
pub fn is_reachable(path: &Path) -> bool {
    path.is_dir()
}

/// Absolute, with links resolved, and without Windows' `\\?\` prefix, so it
/// matches the paths the watcher reports.
pub fn normalize(path: &Path) -> AppResult<PathBuf> {
    if path.as_os_str().is_empty() {
        return Err(AppError::Invalid("Choose a folder".into()));
    }
    let meta = std::fs::metadata(path).map_err(|_| {
        AppError::Invalid(format!("{} doesn't exist or can't be read", path.display()))
    })?;
    if !meta.is_dir() {
        return Err(AppError::Invalid(format!(
            "{} is not a folder",
            path.display()
        )));
    }
    let canon = strip_verbatim(std::fs::canonicalize(path)?);
    if canon.parent().is_none() {
        return Err(AppError::Invalid(
            "A whole disk can't be added. Choose a folder on it.".into(),
        ));
    }
    Ok(canon)
}

#[cfg(windows)]
fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        if rest.as_bytes().get(1) == Some(&b':') {
            return PathBuf::from(rest);
        }
    }
    p
}

#[cfg(not(windows))]
fn strip_verbatim(p: PathBuf) -> PathBuf {
    p
}

pub(crate) fn home_dir() -> Option<PathBuf> {
    let var = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    std::env::var_os(var)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

pub fn display_path(path: &str) -> String {
    let p = Path::new(path);
    if let Some(home) = home_dir()
        && let Ok(rest) = p.strip_prefix(&home)
    {
        let sep = std::path::MAIN_SEPARATOR;
        return if rest.as_os_str().is_empty() {
            "~".into()
        } else {
            format!("~{sep}{}", rest.display())
        };
    }
    path.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn conn() -> Connection {
        Db::open_in_memory().unwrap().into_connection()
    }

    #[test]
    fn add_starts_in_index_only_and_canonicalizes() {
        let mut c = conn();
        let dir = tempfile::tempdir().unwrap();
        let r = add(&mut c, dir.path().to_str().unwrap()).unwrap();
        assert_eq!(r.mode, Mode::IndexOnly);
        assert!(r.online);
        assert_eq!(
            PathBuf::from(&r.path),
            strip_verbatim(std::fs::canonicalize(dir.path()).unwrap())
        );
        assert_eq!(list(&c).unwrap(), vec![r]);
    }

    #[test]
    fn add_rejects_missing_files_and_overlaps() {
        let mut c = conn();
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("sub");
        std::fs::create_dir(&sub).unwrap();
        std::fs::write(dir.path().join("f.txt"), "x").unwrap();

        let err = add(&mut c, dir.path().join("nope").to_str().unwrap()).unwrap_err();
        assert_eq!(err.kind(), "invalid");
        let err = add(&mut c, dir.path().join("f.txt").to_str().unwrap()).unwrap_err();
        assert_eq!(err.kind(), "invalid");

        add(&mut c, sub.to_str().unwrap()).unwrap();
        assert_eq!(
            add(&mut c, sub.to_str().unwrap()).unwrap_err().kind(),
            "conflict"
        );
        assert_eq!(
            add(&mut c, dir.path().to_str().unwrap())
                .unwrap_err()
                .kind(),
            "conflict"
        );
        let deeper = sub.join("deeper");
        std::fs::create_dir(&deeper).unwrap();
        assert_eq!(
            add(&mut c, deeper.to_str().unwrap()).unwrap_err().kind(),
            "conflict"
        );

        // A sibling whose name starts the same way is fine.
        let sub2 = dir.path().join("sub2");
        std::fs::create_dir(&sub2).unwrap();
        add(&mut c, sub2.to_str().unwrap()).unwrap();
    }

    #[test]
    fn set_mode_and_remove() {
        let mut c = conn();
        let dir = tempfile::tempdir().unwrap();
        let r = add(&mut c, dir.path().to_str().unwrap()).unwrap();
        assert_eq!(
            set_mode(&mut c, r.id, Mode::Managed).unwrap().mode,
            Mode::Managed
        );
        assert_eq!(
            set_mode(&mut c, r.id, Mode::IndexOnly).unwrap().mode,
            Mode::IndexOnly
        );
        remove(&mut c, r.id).unwrap();
        assert_eq!(remove(&mut c, r.id).unwrap_err().kind(), "not_found");
        assert!(dir.path().exists());
    }

    #[test]
    fn display_path_shortens_home() {
        if let Some(home) = home_dir() {
            let p = home.join("Work");
            let sep = std::path::MAIN_SEPARATOR;
            assert_eq!(display_path(p.to_str().unwrap()), format!("~{sep}Work"));
            assert_eq!(display_path(home.to_str().unwrap()), "~");
        }
        assert_eq!(display_path("/opt/data"), "/opt/data");
    }
}
