//! Suggested files: files with no workspace that look like they belong to one.
//!
//! A file is suggested for a workspace when
//! - one of the workspace's rules matches it (`rules.pattern`, a `*`/`?` glob
//!   matched against the name, or against the relative path when the pattern
//!   has a `/`, without regard to case), or
//! - a word of its name is the first word of the workspace's name, such as
//!   `falcon-db-backup.sql` for Falcon Logistics.
//!
//! Accepting assigns the workspace; rejecting is remembered per workspace.

use rusqlite::{Connection, params};

use super::category::words;
use super::{Category, FileRow, ensure_files_exist, ensure_workspace, get_many};
use crate::error::AppResult;
use crate::indexer::ignore::glob;

/// The most suggestions shown at once.
pub const LIMIT: usize = 50;

struct Matcher {
    name_globs: Vec<Vec<char>>,
    path_globs: Vec<Vec<char>>,
    word: Option<String>,
}

impl Matcher {
    fn load(conn: &Connection, workspace_id: i64) -> AppResult<Self> {
        let mut name_globs = Vec::new();
        let mut path_globs = Vec::new();
        let mut stmt = conn
            .prepare("SELECT pattern FROM rules WHERE workspace_id = ?1 ORDER BY priority DESC")?;
        for p in stmt.query_map([workspace_id], |r| r.get::<_, String>(0))? {
            let p = p?.trim().to_lowercase().replace('\\', "/");
            if p.is_empty() {
                continue;
            }
            if p.contains('/') {
                path_globs.push(p.trim_start_matches('/').chars().collect());
            } else {
                name_globs.push(p.chars().collect());
            }
        }
        let name: String = conn.query_row(
            "SELECT name FROM workspaces WHERE id = ?1",
            [workspace_id],
            |r| r.get(0),
        )?;
        // Short first words ("A", "My") would match far too much.
        let word = words(&format!("{name}.x"))
            .into_iter()
            .next()
            .filter(|w| w.chars().count() >= 3 && !w.chars().all(|c| c.is_ascii_digit()));
        Ok(Self {
            name_globs,
            path_globs,
            word,
        })
    }

    fn is_empty(&self) -> bool {
        self.name_globs.is_empty() && self.path_globs.is_empty() && self.word.is_none()
    }

    fn matches(&self, name: &str, rel_path: &str) -> bool {
        let lname: Vec<char> = name.to_lowercase().chars().collect();
        if self.name_globs.iter().any(|g| glob(g, &lname)) {
            return true;
        }
        if !self.path_globs.is_empty() {
            let lpath: Vec<char> = rel_path.to_lowercase().chars().collect();
            if self.path_globs.iter().any(|g| glob(g, &lpath)) {
                return true;
            }
        }
        self.word
            .as_ref()
            .is_some_and(|w| words(name).iter().any(|x| x == w))
    }
}

/// Up to `LIMIT` files suggested for the workspace, newest first. With a
/// category, only files in it.
pub fn list(
    conn: &Connection,
    workspace_id: i64,
    category: Option<Category>,
) -> AppResult<Vec<FileRow>> {
    ensure_workspace(conn, workspace_id)?;
    let m = Matcher::load(conn, workspace_id)?;
    if m.is_empty() {
        return Ok(Vec::new());
    }
    let mut stmt = conn.prepare(
        "SELECT f.id, f.name, f.rel_path FROM files f
          WHERE f.workspace_id IS NULL AND f.missing_since IS NULL
            AND (?2 IS NULL OR f.category = ?2)
            AND NOT EXISTS (SELECT 1 FROM suggestion_dismissals d
                             WHERE d.file_id = f.id AND d.workspace_id = ?1)
          ORDER BY f.mtime IS NULL, f.mtime DESC, f.id DESC",
    )?;
    let mut rows = stmt.query(params![workspace_id, category.map(Category::as_str)])?;
    let mut ids = Vec::new();
    while let Some(r) = rows.next()? {
        let (id, name, rel_path): (i64, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
        if m.matches(&name, &rel_path) {
            ids.push(id);
            if ids.len() == LIMIT {
                break;
            }
        }
    }
    get_many(conn, &ids)
}

/// Stops suggesting this file for this workspace.
pub fn dismiss(conn: &Connection, file_id: i64, workspace_id: i64) -> AppResult<()> {
    ensure_workspace(conn, workspace_id)?;
    ensure_files_exist(conn, &[file_id])?;
    conn.execute(
        "INSERT OR IGNORE INTO suggestion_dismissals (file_id, workspace_id) VALUES (?1, ?2)",
        params![file_id, workspace_id],
    )?;
    Ok(())
}
