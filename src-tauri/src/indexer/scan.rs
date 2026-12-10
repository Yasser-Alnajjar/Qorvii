//! Walks a folder and brings the `files` table in line with what is on disk.
//!
//! One algorithm serves both the full scan and the watcher: [`reconcile`]
//! takes the files found under a scope (the whole root, or one path in it)
//! and, for that scope:
//!
//! 1. Marks rows that weren't found as missing, and deletes rows the ignore
//!    list now covers.
//! 2. For each file found, in batches of [`BATCH`] per transaction:
//!    - a row at the same path is updated in place;
//!    - otherwise a row with the same `file_key` whose old path is gone is
//!      moved here (rename or move: the `id` stays);
//!    - otherwise a single missing row with the same size and `quick_hash`
//!      is moved here (a file a sync tool rewrote);
//!    - otherwise a new row is inserted.
//! 3. Drops rows that have been missing longer than the `missing_days`
//!    setting (30 days unless changed).
//!
//! Hashing and walking run outside the database lock; only the writes take it.
//! Nothing here writes to the disk.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use rayon::prelude::*;
use rusqlite::{Connection, params};
use serde::Serialize;
use walkdir::WalkDir;

use super::identity;
use super::ignore::IgnoreList;
use super::roots::{self, Root};
use crate::db::Db;
use crate::error::AppResult;

pub const BATCH: usize = 500;
const WALK_REPORT_EVERY: usize = 1000;

/// A file found on disk.
#[derive(Debug, Clone)]
pub struct Entry {
    /// Relative to the root, `/`-separated on every platform.
    pub rel_path: String,
    pub name: String,
    pub ext: Option<String>,
    pub size: i64,
    pub mtime: Option<i64>,
    pub file_key: Option<String>,
}

#[derive(Debug, Clone, Copy)]
pub enum Phase {
    Walking { found: usize },
    Indexing { done: usize, total: usize },
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Stats {
    pub seen: usize,
    pub added: usize,
    pub updated: usize,
    pub moved: usize,
    pub missing: usize,
    pub ignored_removed: usize,
    pub purged: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Done(Stats),
    /// The folder isn't reachable (an unplugged disk). Its metadata is kept.
    Offline,
    /// The root was removed while scanning.
    Gone,
}

/// Which rows a reconcile pass may mark missing.
#[derive(Debug, Clone, Copy)]
pub enum Scope<'a> {
    All,
    /// This relative path and everything under it.
    Under(&'a str),
}

pub fn rel_path_of(root: &Path, abs: &Path) -> Option<String> {
    let rel = abs.strip_prefix(root).ok()?;
    let mut parts = Vec::new();
    for c in rel.components() {
        match c {
            std::path::Component::Normal(s) => parts.push(s.to_str()?),
            _ => return None,
        }
    }
    Some(parts.join("/"))
}

pub fn abs_path(root: &Path, rel_path: &str) -> PathBuf {
    let mut p = root.to_path_buf();
    p.extend(rel_path.split('/').filter(|s| !s.is_empty()));
    p
}

fn entry_for(root: &Path, abs: &Path, meta: &std::fs::Metadata) -> Option<Entry> {
    let rel_path = rel_path_of(root, abs)?;
    if rel_path.is_empty() {
        return None;
    }
    let name = rel_path.rsplit('/').next()?.to_string();
    let ext = Path::new(&name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase());
    Some(Entry {
        rel_path,
        name,
        ext,
        size: meta.len() as i64,
        mtime: identity::mtime_ms(meta),
        file_key: identity::file_key(abs, meta),
    })
}

/// Every file under `start` (a folder or a single file inside `root`),
/// skipping ignored names. Symlinks are not followed. Unreadable entries and
/// names that aren't valid text are skipped.
pub fn walk(
    root: &Path,
    start: &Path,
    ignore: &IgnoreList,
    on_found: &mut dyn FnMut(usize),
) -> Vec<Entry> {
    let mut out = Vec::new();
    let ignore = ignore.matcher(root);
    let walker = WalkDir::new(start)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            e.depth() == 0
                || !(e.file_name().to_str().is_none()
                    || ignore.is_ignored_abs(e.path(), e.file_type().is_dir()))
        });
    for e in walker.flatten() {
        if !e.file_type().is_file() {
            continue;
        }
        // The start itself, when it's a single file the watcher reported.
        if e.depth() == 0 && ignore.is_ignored_abs(e.path(), false) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(e.path()) else {
            continue;
        };
        if let Some(entry) = entry_for(root, e.path(), &meta) {
            out.push(entry);
            if out.len() % WALK_REPORT_EVERY == 0 {
                on_found(out.len());
            }
        }
    }
    on_found(out.len());
    out
}

struct Existing {
    id: i64,
    size: i64,
    mtime: Option<i64>,
    file_key: Option<String>,
    quick_hash: Option<String>,
    missing: bool,
}

fn like_escape(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn load_scope(
    conn: &Connection,
    root_id: i64,
    scope: Scope,
) -> AppResult<HashMap<String, Existing>> {
    let base = "SELECT id, rel_path, size, mtime, file_key, quick_hash, missing_since IS NOT NULL
                FROM files WHERE root_id = ?1";
    let map_row = |r: &rusqlite::Row| {
        Ok((
            r.get::<_, String>(1)?,
            Existing {
                id: r.get(0)?,
                size: r.get(2)?,
                mtime: r.get(3)?,
                file_key: r.get(4)?,
                quick_hash: r.get(5)?,
                missing: r.get(6)?,
            },
        ))
    };
    let rows: Vec<(String, Existing)> = match scope {
        Scope::All => conn
            .prepare(base)?
            .query_map([root_id], map_row)?
            .collect::<Result<_, _>>()?,
        Scope::Under(p) => conn
            .prepare(&format!(
                "{base} AND (rel_path = ?2 OR rel_path LIKE ?3 ESCAPE '\\')"
            ))?
            .query_map(
                params![root_id, p, format!("{}/%", like_escape(p))],
                map_row,
            )?
            .collect::<Result<_, _>>()?,
    };
    Ok(rows.into_iter().collect())
}

/// Whether `path` exists with exactly this name. On case-insensitive disks
/// `a.txt` "exists" after a rename to `A.txt`; this tells them apart.
fn exists_exact(path: &Path) -> bool {
    if std::fs::symlink_metadata(path).is_err() {
        return false;
    }
    if cfg!(any(target_os = "macos", windows)) {
        let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else {
            return true;
        };
        match std::fs::read_dir(parent) {
            Ok(rd) => rd.flatten().any(|e| e.file_name() == name),
            Err(_) => true,
        }
    } else {
        true
    }
}

/// Brings the rows in `scope` in line with `entries` (the files found there).
pub fn reconcile(
    db: &Db,
    root: &Root,
    scope: Scope,
    entries: &[Entry],
    ignore: &IgnoreList,
    progress: &mut dyn FnMut(Phase),
) -> AppResult<Outcome> {
    let root_path = root.path_buf();
    let matcher = ignore.matcher(&root_path);
    let mut stats = Stats {
        seen: entries.len(),
        ..Stats::default()
    };
    let seen: HashSet<&str> = entries.iter().map(|e| e.rel_path.as_str()).collect();

    // 1. Rows in scope that weren't found.
    let existing = db.blocking(|c| {
        if !roots::exists(c, root.id)? {
            return Ok(None);
        }
        let existing = load_scope(c, root.id, scope)?;
        let tx = c.transaction()?;
        {
            let mut del = tx.prepare("DELETE FROM files WHERE id = ?1")?;
            let mut miss =
                tx.prepare("UPDATE files SET missing_since = datetime('now') WHERE id = ?1")?;
            for (rel, row) in &existing {
                if seen.contains(rel.as_str()) {
                    continue;
                }
                if matcher.is_ignored(rel, false) {
                    del.execute([row.id])?;
                    stats.ignored_removed += 1;
                } else if !row.missing {
                    miss.execute([row.id])?;
                    stats.missing += 1;
                }
            }
        }
        tx.commit()?;
        Ok(Some(existing))
    })?;
    let Some(mut existing) = existing else {
        return Ok(Outcome::Gone);
    };

    // 2. Files found, in batches.
    let total = entries.len();
    progress(Phase::Indexing { done: 0, total });
    for (i, batch) in entries.chunks(BATCH).enumerate() {
        let hashes: Vec<Option<String>> = batch
            .par_iter()
            .map(|e| {
                let keep = existing.get(&e.rel_path).and_then(|row| {
                    (row.size == e.size && row.mtime == e.mtime)
                        .then(|| row.quick_hash.clone())
                        .flatten()
                });
                keep.or_else(|| identity::quick_hash(&abs_path(&root_path, &e.rel_path)).ok())
            })
            .collect();

        let gone = db.blocking(|c| {
            if !roots::exists(c, root.id)? {
                return Ok(true);
            }
            let tx = c.transaction()?;
            for (e, hash) in batch.iter().zip(hashes) {
                apply_entry(&tx, root.id, &root_path, e, hash, &mut existing, &mut stats)?;
            }
            tx.commit()?;
            Ok(false)
        })?;
        if gone {
            return Ok(Outcome::Gone);
        }
        progress(Phase::Indexing {
            done: (i * BATCH + batch.len()).min(total),
            total,
        });
    }

    // 3. Rows missing for too long.
    stats.purged = db.blocking(|c| purge_missing(c, root.id))?;
    Ok(Outcome::Done(stats))
}

fn apply_entry(
    tx: &Connection,
    root_id: i64,
    root_path: &Path,
    e: &Entry,
    hash: Option<String>,
    existing: &mut HashMap<String, Existing>,
    stats: &mut Stats,
) -> AppResult<()> {
    if let Some(row) = existing.get(&e.rel_path) {
        let changed = row.size != e.size
            || row.mtime != e.mtime
            || row.file_key != e.file_key
            || row.quick_hash != hash;
        if changed || row.missing {
            tx.execute(
                "UPDATE files SET size = ?2, mtime = ?3, file_key = ?4, quick_hash = ?5,
                        missing_since = NULL
                 WHERE id = ?1",
                params![row.id, e.size, e.mtime, e.file_key, hash],
            )?;
            stats.updated += 1;
        }
        return Ok(());
    }

    // A row can already hold this path when `existing` is stale (something
    // else wrote to the table meanwhile). Update it instead of colliding.
    let occupant: Option<i64> = tx
        .query_row(
            "SELECT id FROM files WHERE root_id = ?1 AND rel_path = ?2",
            params![root_id, e.rel_path],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = occupant {
        tx.execute(
            "UPDATE files SET size = ?2, mtime = ?3, file_key = ?4, quick_hash = ?5,
                    missing_since = NULL
             WHERE id = ?1",
            params![id, e.size, e.mtime, e.file_key, hash],
        )?;
        stats.updated += 1;
        return Ok(());
    }

    if let Some((id, old)) = find_moved(tx, root_id, root_path, e, hash.as_deref())? {
        tx.execute(
            "UPDATE files SET rel_path = ?2, name = ?3, ext = ?4, size = ?5, mtime = ?6,
                    file_key = ?7, quick_hash = ?8, missing_since = NULL
             WHERE id = ?1",
            params![
                id, e.rel_path, e.name, e.ext, e.size, e.mtime, e.file_key, hash
            ],
        )?;
        existing.remove(&old);
        stats.moved += 1;
        return Ok(());
    }

    tx.execute(
        "INSERT INTO files (root_id, rel_path, name, ext, size, mtime, file_key, quick_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            root_id, e.rel_path, e.name, e.ext, e.size, e.mtime, e.file_key, hash
        ],
    )?;
    stats.added += 1;
    Ok(())
}

/// A row that is this file under an old path: same `file_key` and the old
/// path is gone, or else exactly one missing row with the same size and hash.
fn find_moved(
    tx: &Connection,
    root_id: i64,
    root_path: &Path,
    e: &Entry,
    hash: Option<&str>,
) -> AppResult<Option<(i64, String)>> {
    if let Some(key) = &e.file_key {
        let mut stmt = tx.prepare_cached(
            "SELECT id, rel_path, missing_since IS NOT NULL FROM files
             WHERE root_id = ?1 AND file_key = ?2 AND rel_path <> ?3",
        )?;
        let rows = stmt
            .query_map(params![root_id, key, e.rel_path], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, bool>(2)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for (id, old, missing) in rows {
            if missing || !exists_exact(&abs_path(root_path, &old)) {
                return Ok(Some((id, old)));
            }
        }
    }

    if let Some(hash) = hash {
        let mut stmt = tx.prepare_cached(
            "SELECT id, rel_path FROM files
             WHERE root_id = ?1 AND size = ?2 AND quick_hash = ?3 AND missing_since IS NOT NULL
             LIMIT 2",
        )?;
        let mut rows = stmt
            .query_map(params![root_id, e.size, hash], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if rows.len() == 1 {
            return Ok(rows.pop());
        }
    }
    Ok(None)
}

pub fn purge_missing(conn: &Connection, root_id: i64) -> AppResult<usize> {
    Ok(conn.execute(
        "DELETE FROM files WHERE root_id = ?1 AND missing_since IS NOT NULL
           AND missing_since < datetime('now', ?2)",
        params![
            root_id,
            format!("-{} days", crate::settings::missing_days(conn)?)
        ],
    )?)
}

/// Walks the whole root and reconciles it. Marks the root offline, and keeps
/// its rows untouched, if the folder can't be reached.
pub fn full_scan(
    db: &Db,
    root_id: i64,
    ignore: &IgnoreList,
    progress: &mut dyn FnMut(Phase),
) -> AppResult<Outcome> {
    let Some(root) = db.blocking(|c| {
        if roots::exists(c, root_id)? {
            Ok(Some(roots::get(c, root_id)?))
        } else {
            Ok(None)
        }
    })?
    else {
        return Ok(Outcome::Gone);
    };
    let path = root.path_buf();
    if !roots::is_reachable(&path) {
        db.blocking(|c| roots::set_online(c, root_id, false))?;
        return Ok(Outcome::Offline);
    }
    if !root.online {
        db.blocking(|c| roots::set_online(c, root_id, true))?;
    }

    let entries = walk(&path, &path, ignore, &mut |found| {
        progress(Phase::Walking { found })
    });
    // The disk may have gone while walking: don't mark everything missing.
    if !roots::is_reachable(&path) {
        db.blocking(|c| roots::set_online(c, root_id, false))?;
        return Ok(Outcome::Offline);
    }
    let outcome = reconcile(db, &root, Scope::All, &entries, ignore, progress)?;
    if matches!(outcome, Outcome::Done(_)) {
        db.blocking(|c| roots::mark_scanned(c, root_id))?;
    }
    Ok(outcome)
}

/// Re-checks the given paths after the watcher reported changes to them.
/// Each path is reconciled with what is there now: a folder is walked, a file
/// is looked at, and a path that is gone marks its rows missing.
pub fn apply_changes(
    db: &Db,
    root_id: i64,
    paths: &[PathBuf],
    ignore: &IgnoreList,
) -> AppResult<Outcome> {
    let Some(root) = db.blocking(|c| {
        if roots::exists(c, root_id)? {
            Ok(Some(roots::get(c, root_id)?))
        } else {
            Ok(None)
        }
    })?
    else {
        return Ok(Outcome::Gone);
    };
    let root_path = root.path_buf();
    if !roots::is_reachable(&root_path) {
        db.blocking(|c| roots::set_online(c, root_id, false))?;
        return Ok(Outcome::Offline);
    }

    // Relative paths, without duplicates or paths under another one.
    let mut rels: Vec<String> = paths
        .iter()
        .filter_map(|p| rel_path_of(&root_path, p))
        .collect();
    if rels.iter().any(|r| r.is_empty()) {
        return full_scan(db, root_id, ignore, &mut |_| {});
    }
    rels.sort();
    rels.dedup();
    let rels: Vec<&String> = rels
        .iter()
        .filter(|r| {
            !rels.iter().any(|o| {
                o.len() < r.len() && r.starts_with(o.as_str()) && r.as_bytes()[o.len()] == b'/'
            })
        })
        .collect();

    // Paths that exist first, so a rename's new path claims the row before
    // the old path is looked at.
    let (present, gone): (Vec<&String>, Vec<&String>) = rels
        .into_iter()
        .partition(|r| exists_exact(&abs_path(&root_path, r)));

    let mut total = Stats::default();
    for rel in present.into_iter().chain(gone) {
        let abs = abs_path(&root_path, rel);
        let entries = if ignore
            .matcher(&root_path)
            .is_ignored_abs(&abs, abs.is_dir())
            || !exists_exact(&abs)
        {
            Vec::new()
        } else {
            walk(&root_path, &abs, ignore, &mut |_| {})
        };
        match reconcile(db, &root, Scope::Under(rel), &entries, ignore, &mut |_| {})? {
            Outcome::Done(s) => {
                total.seen += s.seen;
                total.added += s.added;
                total.updated += s.updated;
                total.moved += s.moved;
                total.missing += s.missing;
                total.ignored_removed += s.ignored_removed;
                total.purged += s.purged;
            }
            other => return Ok(other),
        }
    }
    Ok(Outcome::Done(total))
}

#[cfg(test)]
mod tests;
