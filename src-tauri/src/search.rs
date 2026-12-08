//! ⌘K search: one query across files, scripts and tasks, grouped by type.
//!
//! - Files go through FTS5 (`files_fts`: name, path, tags, notes). Every word
//!   typed must match the start of a word in one of them, so `inv 2026`
//!   finds `Invoice-March-2026.pdf`. Files whose names hold every word come
//!   first.
//! - Scripts and tasks are few, so a `LIKE` per word is enough.
//! - Things in archived workspaces are left out unless asked for; how many
//!   were left out is counted so the UI can say so.

use rusqlite::types::Value;
use rusqlite::{Connection, params_from_iter};
use serde::{Deserialize, Serialize};

use crate::error::AppResult;
use crate::files::{self, FileRow};

/// The most characters a query may have; longer input is cut.
pub const QUERY_MAX: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Files,
    Scripts,
    Tasks,
}

/// What to search. Every field that is set narrows the search.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Scope {
    /// One type only, or everything.
    pub kind: Option<Kind>,
    pub workspace_id: Option<i64>,
    pub include_archived: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ScriptHit {
    pub id: i64,
    pub name: String,
    pub runtime: String,
    pub workspace_id: Option<i64>,
    /// The script's file, home shown as `~`. None for a saved command.
    pub location: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TaskHit {
    pub id: i64,
    pub title: String,
    pub status: String,
    /// `YYYY-MM-DD`
    pub due: Option<String>,
    pub workspace_id: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Results {
    pub files: Vec<FileRow>,
    pub scripts: Vec<ScriptHit>,
    pub tasks: Vec<TaskHit>,
    /// Matches left out because their workspace is archived.
    pub archived_matches: i64,
}

/// The words of a query: split on spaces, quotes dropped, at most 12.
pub fn words(q: &str) -> Vec<String> {
    let q: String = q.chars().take(QUERY_MAX).collect();
    q.split_whitespace()
        .map(|w| w.replace('"', ""))
        .filter(|w| !w.is_empty())
        .take(12)
        .collect()
}

/// An FTS5 query where every word is a quoted prefix: `"inv"* "2026"*`.
/// Quoting makes operators and punctuation plain text.
pub fn fts_query(words: &[String]) -> Option<String> {
    let parts: Vec<String> = words
        .iter()
        // Words that are only punctuation have no tokens and would match nothing.
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .map(|w| format!("\"{w}\"*"))
        .collect();
    (!parts.is_empty()).then(|| parts.join(" "))
}

fn like_pattern(w: &str) -> String {
    let escaped = w
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

/// `AND`s one `LIKE` per word over `cols` (any column may match it).
fn like_all(words: &[String], cols: &[&str], params: &mut Vec<Value>) -> String {
    let mut parts = Vec::new();
    for w in words {
        let any: Vec<String> = cols
            .iter()
            .map(|c| format!("{c} LIKE ? ESCAPE '\\'"))
            .collect();
        for _ in cols {
            params.push(like_pattern(w).into());
        }
        parts.push(format!("({})", any.join(" OR ")));
    }
    parts.join(" AND ")
}

/// `workspace_id` narrowing and the archived rule for a table alias.
fn ws_clause(alias: &str, scope: &Scope, archived: bool, params: &mut Vec<Value>) -> String {
    let mut s = String::new();
    if let Some(ws) = scope.workspace_id {
        s.push_str(&format!(" AND {alias}.workspace_id = ?"));
        params.push(ws.into());
    }
    if archived {
        s.push_str(&format!(
            " AND EXISTS (SELECT 1 FROM workspaces w
                           WHERE w.id = {alias}.workspace_id AND w.status = 'archived')"
        ));
    } else if !scope.include_archived {
        s.push_str(&format!(
            " AND NOT EXISTS (SELECT 1 FROM workspaces w
                               WHERE w.id = {alias}.workspace_id AND w.status = 'archived')"
        ));
    }
    s
}

fn limits(scope: &Scope) -> (usize, usize, usize) {
    match scope.kind {
        None => (20, 6, 6),
        Some(Kind::Files) => (60, 0, 0),
        Some(Kind::Scripts) => (0, 60, 0),
        Some(Kind::Tasks) => (0, 0, 60),
    }
}

/// Files that match, best first, in two tiers: names that hold every word,
/// then the rest (path or tags). Within a tier, shorter names (closer
/// matches) and newer files come first; missing files always last.
///
/// Ordering by `bm25()` reads every match's position lists, which costs too
/// much when a word matches tens of thousands of files.
fn file_ids(conn: &Connection, fts: &str, scope: &Scope, limit: usize) -> AppResult<Vec<i64>> {
    let mut out: Vec<i64> = Vec::new();
    for tier in [format!("{{name}} : ({fts})"), fts.to_string()] {
        if out.len() >= limit {
            break;
        }
        let mut params: Vec<Value> = vec![tier.into()];
        let ws = ws_clause("f", scope, false, &mut params);
        let skip = if out.is_empty() {
            String::new()
        } else {
            let marks = vec!["?"; out.len()].join(",");
            params.extend(out.iter().map(|&id| Value::from(id)));
            format!(" AND f.id NOT IN ({marks})")
        };
        params.push(((limit - out.len()) as i64).into());
        let sql = format!(
            "SELECT f.id FROM files_fts JOIN files f ON f.id = files_fts.rowid
              WHERE files_fts MATCH ?{ws}{skip}
              ORDER BY f.missing_since IS NOT NULL, length(f.name), f.mtime DESC, f.id DESC
              LIMIT ?"
        );
        let mut stmt = conn.prepare(&sql)?;
        let ids: Vec<i64> = stmt
            .query_map(params_from_iter(params.iter()), |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        out.extend(ids);
    }
    Ok(out)
}

/// How many files match in archived workspaces.
fn archived_files(conn: &Connection, fts: &str, scope: &Scope) -> AppResult<i64> {
    let mut params: Vec<Value> = vec![fts.to_string().into()];
    let ws = ws_clause("f", scope, true, &mut params);
    Ok(conn.query_row(
        &format!(
            "SELECT count(*) FROM files_fts JOIN files f ON f.id = files_fts.rowid
              WHERE files_fts MATCH ?{ws}"
        ),
        params_from_iter(params.iter()),
        |r| r.get(0),
    )?)
}

fn scripts(
    conn: &Connection,
    words: &[String],
    scope: &Scope,
    limit: usize,
    archived: bool,
) -> AppResult<(Vec<ScriptHit>, i64)> {
    let mut params = Vec::new();
    let like = like_all(words, &["s.name", "coalesce(f.name, '')"], &mut params);
    let ws = ws_clause("s", scope, archived, &mut params);
    let from = format!(
        "FROM scripts s
           LEFT JOIN files f ON f.id = s.file_id
           LEFT JOIN roots r ON r.id = f.root_id
          WHERE {like}{ws}"
    );
    if archived {
        let n = conn.query_row(
            &format!("SELECT count(*) {from}"),
            params_from_iter(params.iter()),
            |r| r.get(0),
        )?;
        return Ok((Vec::new(), n));
    }
    params.push((limit as i64).into());
    let mut stmt = conn.prepare(&format!(
        "SELECT s.id, s.name, s.runtime, s.workspace_id, r.path, f.rel_path {from}
          ORDER BY s.name COLLATE NOCASE LIMIT ?"
    ))?;
    let hits = stmt
        .query_map(params_from_iter(params.iter()), |r| {
            let root: Option<String> = r.get(4)?;
            let rel: Option<String> = r.get(5)?;
            let location = root.zip(rel).map(|(root, rel)| {
                let abs = crate::indexer::scan::abs_path(std::path::Path::new(&root), &rel);
                crate::indexer::roots::display_path(&abs.to_string_lossy())
            });
            Ok(ScriptHit {
                id: r.get(0)?,
                name: r.get(1)?,
                runtime: r.get(2)?,
                workspace_id: r.get(3)?,
                location,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok((hits, 0))
}

fn tasks(
    conn: &Connection,
    words: &[String],
    scope: &Scope,
    limit: usize,
    archived: bool,
) -> AppResult<(Vec<TaskHit>, i64)> {
    let mut params = Vec::new();
    let like = like_all(words, &["t.title", "coalesce(t.notes, '')"], &mut params);
    let ws = ws_clause("t", scope, archived, &mut params);
    let from = format!("FROM tasks t WHERE {like}{ws}");
    if archived {
        let n = conn.query_row(
            &format!("SELECT count(*) {from}"),
            params_from_iter(params.iter()),
            |r| r.get(0),
        )?;
        return Ok((Vec::new(), n));
    }
    params.push((limit as i64).into());
    // Open tasks first, the ones due soonest at the top.
    let mut stmt = conn.prepare(&format!(
        "SELECT t.id, t.title, t.status, t.due, t.workspace_id {from}
          ORDER BY t.status = 'done', t.due IS NULL, t.due, t.priority DESC, t.id DESC
          LIMIT ?"
    ))?;
    let hits = stmt
        .query_map(params_from_iter(params.iter()), |r| {
            Ok(TaskHit {
                id: r.get(0)?,
                title: r.get(1)?,
                status: r.get(2)?,
                due: r.get(3)?,
                workspace_id: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok((hits, 0))
}

pub fn search(conn: &Connection, q: &str, scope: &Scope) -> AppResult<Results> {
    let words = words(q);
    let mut out = Results::default();
    if words.is_empty() {
        return Ok(out);
    }
    let (nf, ns, nt) = limits(scope);
    // Counting archived matches is only needed when they are hidden and
    // no archived workspace was picked.
    let count_archived = !scope.include_archived;

    if nf > 0
        && let Some(fts) = fts_query(&words)
    {
        let ids = file_ids(conn, &fts, scope, nf)?;
        out.files = files::get_many(conn, &ids)?;
        if count_archived {
            out.archived_matches += archived_files(conn, &fts, scope)?;
        }
    }
    if ns > 0 {
        out.scripts = scripts(conn, &words, scope, ns, false)?.0;
        if count_archived {
            out.archived_matches += scripts(conn, &words, scope, 0, true)?.1;
        }
    }
    if nt > 0 {
        out.tasks = tasks(conn, &words, scope, nt, false)?.0;
        if count_archived {
            out.archived_matches += tasks(conn, &words, scope, 0, true)?.1;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests;
