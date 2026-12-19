//! ⌘K search: one query across files, scripts, tasks and notes, grouped by type.
//!
//! - Files go through FTS5 (`files_fts`: name, path, tags, notes). Every word
//!   typed must match the start of a word in one of them, so `inv 2026`
//!   finds `Invoice-March-2026.pdf`. Files whose names hold every word come
//!   first.
//! - Scripts, tasks and notes are few, so a `LIKE` per word is enough. A
//!   note matches on its title or, for Markdown, its text.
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
    Folders,
    Scripts,
    Tasks,
    Notes,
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
    /// `HH:MM`, only with a due date.
    pub due_time: Option<String>,
    pub workspace_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NoteHit {
    pub id: i64,
    pub title: String,
    /// `markdown` or `diagram`.
    pub kind: String,
    pub workspace_id: Option<i64>,
    pub updated_at: String,
}

/// A folder inside an added folder (or the added folder itself) whose name
/// matches. Found through the paths of the files in it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FolderHit {
    pub root_id: i64,
    /// Relative to the root; empty for the root itself.
    pub rel_dir: String,
    pub name: String,
    /// Absolute path on disk.
    pub path: String,
    /// The path with the home folder shown as `~`.
    pub location: String,
    pub online: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Results {
    pub files: Vec<FileRow>,
    pub folders: Vec<FolderHit>,
    pub scripts: Vec<ScriptHit>,
    pub tasks: Vec<TaskHit>,
    pub notes: Vec<NoteHit>,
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

/// How many files, folders, scripts, tasks and notes to return.
fn limits(scope: &Scope) -> (usize, usize, usize, usize, usize) {
    match scope.kind {
        None => (20, 5, 6, 6, 6),
        Some(Kind::Files) => (60, 0, 0, 0, 0),
        Some(Kind::Folders) => (0, 60, 0, 0, 0),
        Some(Kind::Scripts) => (0, 0, 60, 0, 0),
        Some(Kind::Tasks) => (0, 0, 0, 60, 0),
        Some(Kind::Notes) => (0, 0, 0, 0, 60),
    }
}

/// Lower-case runs of letters and digits, the way FTS5 splits text.
fn tokens(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(str::to_lowercase)
        .collect()
}

/// How many files' paths are read to find folders. Enough for any folder
/// with a matching name to show up, while broad words stay fast.
const FOLDER_SCAN: i64 = 5000;

/// Folders whose own name matches a word, and whose path holds every word.
/// Ones whose name holds every word come first, then shallower ones.
fn folders(
    conn: &Connection,
    words: &[String],
    fts: &str,
    scope: &Scope,
    limit: usize,
) -> AppResult<Vec<FolderHit>> {
    use std::collections::HashMap;
    let want: Vec<String> = words.iter().flat_map(|w| tokens(w)).collect();
    if want.is_empty() {
        return Ok(Vec::new());
    }
    let has = |toks: &[String], w: &String| toks.iter().any(|t| t.starts_with(w.as_str()));

    let mut params: Vec<Value> = vec![format!("{{rel_path}} : ({fts})").into()];
    let ws = ws_clause("f", scope, false, &mut params);
    params.push(FOLDER_SCAN.into());
    let mut stmt = conn.prepare(&format!(
        "SELECT f.root_id, f.rel_path, r.path, r.online
           FROM files_fts JOIN files f ON f.id = files_fts.rowid
           JOIN roots r ON r.id = f.root_id
          WHERE files_fts MATCH ? AND f.missing_since IS NULL{ws}
          LIMIT ?"
    ))?;
    let rows = stmt.query_map(params_from_iter(params.iter()), |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, i64>(3)? != 0,
        ))
    })?;

    // (root, rel_dir) -> (all words in its own name, depth, hit)
    let mut found: HashMap<(i64, String), (bool, usize, FolderHit)> = HashMap::new();
    let mut root_tokens: HashMap<i64, Vec<String>> = HashMap::new();
    // Added folders by their own name, whatever their files are called.
    if scope.workspace_id.is_none() {
        for root in crate::indexer::roots::list(conn)? {
            let own = tokens(&root.name);
            if want.iter().all(|w| has(&own, w)) {
                found.insert(
                    (root.id, String::new()),
                    (
                        true,
                        0,
                        FolderHit {
                            root_id: root.id,
                            rel_dir: String::new(),
                            name: root.name.clone(),
                            path: root.path.clone(),
                            location: root.display_path.clone(),
                            online: root.online,
                        },
                    ),
                );
            }
        }
    }
    for row in rows {
        let (root_id, rel_path, root_path, online) = row?;
        let root_name = std::path::Path::new(&root_path)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| root_path.clone());
        let rtoks = root_tokens
            .entry(root_id)
            .or_insert_with(|| tokens(&root_name))
            .clone();
        let segs: Vec<&str> = rel_path.split('/').collect();
        // Every folder the file is in, the root included (depth 0).
        let mut path_toks = rtoks.clone();
        for depth in 0..segs.len() {
            let (name, own) = if depth == 0 {
                (root_name.clone(), rtoks.clone())
            } else {
                let seg = segs[depth - 1];
                let own = tokens(seg);
                path_toks.extend(own.iter().cloned());
                (seg.to_string(), own)
            };
            let rel_dir = segs[..depth].join("/");
            let key = (root_id, rel_dir.clone());
            if found.contains_key(&key) {
                continue;
            }
            if !want.iter().any(|w| has(&own, w)) || !want.iter().all(|w| has(&path_toks, w)) {
                continue;
            }
            let abs = crate::indexer::scan::abs_path(std::path::Path::new(&root_path), &rel_dir);
            let abs = abs.to_string_lossy().into_owned();
            let all_own = want.iter().all(|w| has(&own, w));
            found.insert(
                key,
                (
                    all_own,
                    depth,
                    FolderHit {
                        root_id,
                        location: crate::indexer::roots::display_path(&abs),
                        path: abs,
                        rel_dir,
                        name,
                        online,
                    },
                ),
            );
        }
    }
    let mut hits: Vec<_> = found.into_values().collect();
    hits.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then(a.1.cmp(&b.1))
            .then_with(|| a.2.path.to_lowercase().cmp(&b.2.path.to_lowercase()))
    });
    Ok(hits.into_iter().take(limit).map(|h| h.2).collect())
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
        "SELECT t.id, t.title, t.status, t.due, t.due_time, t.workspace_id {from}
          ORDER BY t.status = 'done', t.due IS NULL, t.due, t.due_time IS NULL, t.due_time, t.priority DESC, t.id DESC
          LIMIT ?"
    ))?;
    let hits = stmt
        .query_map(params_from_iter(params.iter()), |r| {
            Ok(TaskHit {
                id: r.get(0)?,
                title: r.get(1)?,
                status: r.get(2)?,
                due: r.get(3)?,
                due_time: r.get(4)?,
                workspace_id: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok((hits, 0))
}

fn notes(
    conn: &Connection,
    words: &[String],
    scope: &Scope,
    limit: usize,
    archived: bool,
) -> AppResult<(Vec<NoteHit>, i64)> {
    let mut params = Vec::new();
    // A diagram's text is JSON: only its title is searched, as on the Notes page.
    let like = like_all(
        words,
        &[
            "n.title",
            "CASE n.kind WHEN 'markdown' THEN n.body ELSE '' END",
        ],
        &mut params,
    );
    let ws = ws_clause("n", scope, archived, &mut params);
    let from = format!("FROM notes n WHERE {like}{ws}");
    if archived {
        let n = conn.query_row(
            &format!("SELECT count(*) {from}"),
            params_from_iter(params.iter()),
            |r| r.get(0),
        )?;
        return Ok((Vec::new(), n));
    }
    // A title match first, then the latest changed. The ORDER BY's values
    // come after the WHERE's, as in the SQL.
    let title_like = like_all(words, &["n.title"], &mut params);
    params.push((limit as i64).into());
    let mut stmt = conn.prepare(&format!(
        "SELECT n.id, n.title, n.kind, n.workspace_id, n.updated_at {from}
          ORDER BY NOT ({title_like}), n.updated_at DESC, n.id DESC
          LIMIT ?"
    ))?;
    let hits = stmt
        .query_map(params_from_iter(params.iter()), |r| {
            Ok(NoteHit {
                id: r.get(0)?,
                title: r.get(1)?,
                kind: r.get(2)?,
                workspace_id: r.get(3)?,
                updated_at: r.get(4)?,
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
    let (nf, nd, ns, nt, nn) = limits(scope);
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
    if nd > 0
        && let Some(fts) = fts_query(&words)
    {
        out.folders = folders(conn, &words, &fts, scope, nd)?;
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
    if nn > 0 {
        out.notes = notes(conn, &words, scope, nn, false)?.0;
        if count_archived {
            out.archived_matches += notes(conn, &words, scope, 0, true)?.1;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests;
