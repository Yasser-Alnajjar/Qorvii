//! Apply and Undo. Each operation is written down as soon as it's done, in
//! its own transaction, so a crash halfway still leaves an undoable batch.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::{PlanItem, Template, join, numbered, path_key, save_template, split};
use crate::error::{AppError, AppResult};
use crate::indexer::identity;
use crate::indexer::roots;
use crate::indexer::scan::abs_path;

/// Finder's folder settings. The one file undo removes so that a folder
/// Apply made, and you opened, can go away again.
const FINDER_CRUMB: &str = ".DS_Store";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Skipped {
    pub path: String,
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ApplyReport {
    pub batches: Vec<i64>,
    pub done: usize,
    pub skipped: Vec<Skipped>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct UndoReport {
    pub restored: usize,
    pub skipped: Vec<Skipped>,
    /// Every move in the batch is back.
    pub complete: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Batch {
    pub id: i64,
    pub root_id: i64,
    pub root_name: String,
    pub created_at: String,
    pub template: Option<String>,
    /// `applied` while any of its moves can still be undone.
    pub status: String,
    pub undone_at: Option<String>,
    pub moved: i64,
    pub undone: i64,
}

/// Carries out the chosen plan items. Items are checked again first: a file
/// that moved, changed or vanished since the plan is skipped, not forced.
pub fn apply(
    conn: &mut Connection,
    items: &[PlanItem],
    template: &Template,
) -> AppResult<ApplyReport> {
    save_template(conn, template)?;
    let mut report = ApplyReport::default();
    let mut by_root: BTreeMap<i64, Vec<&PlanItem>> = BTreeMap::new();
    for i in items {
        by_root.entry(i.root_id).or_default().push(i);
    }

    for (root_id, items) in by_root {
        let root = match roots::get(conn, root_id) {
            Ok(r) => r,
            Err(_) => {
                skip_all(&mut report, &items, "Its folder was removed from Qorvii");
                continue;
            }
        };
        if root.mode.as_str() != "managed" {
            skip_all(&mut report, &items, "Its folder isn't managed");
            continue;
        }
        let root_path = root.path_buf();
        if !roots::is_reachable(&root_path) {
            skip_all(&mut report, &items, "Its folder can't be reached");
            continue;
        }
        let mut batch: Option<i64> = None;
        for item in items {
            match apply_one(conn, &root_path, root_id, item, &mut batch, template) {
                Ok(()) => report.done += 1,
                Err(reason) => report.skipped.push(Skipped {
                    path: item.from.clone(),
                    reason,
                }),
            }
        }
        if let Some(b) = batch {
            let moved: i64 = conn.query_row(
                "SELECT count(*) FROM operations WHERE batch_id = ?1 AND kind <> 'mkdir'",
                [b],
                |r| r.get(0),
            )?;
            if moved > 0 {
                report.batches.push(b);
            } else {
                // Nothing moved: take away any folders it made, and the batch.
                undo(conn, b)?;
                conn.execute("DELETE FROM op_batches WHERE id = ?1", [b])?;
            }
        }
    }
    Ok(report)
}

fn skip_all(report: &mut ApplyReport, items: &[&PlanItem], reason: &str) {
    report.skipped.extend(items.iter().map(|i| Skipped {
        path: i.from.clone(),
        reason: reason.into(),
    }));
}

fn ensure_batch(
    conn: &Connection,
    root_id: i64,
    batch: &mut Option<i64>,
    t: &Template,
) -> AppResult<i64> {
    if let Some(b) = *batch {
        return Ok(b);
    }
    conn.execute(
        "INSERT INTO op_batches (root_id, template) VALUES (?1, ?2)",
        params![root_id, t.text()],
    )?;
    let id = conn.last_insert_rowid();
    *batch = Some(id);
    Ok(id)
}

/// A relative path with no empty, `.` or `..` parts.
fn safe_rel(rel: &str) -> bool {
    !rel.is_empty()
        && !rel.starts_with('/')
        && !rel.contains('\\')
        && rel
            .split('/')
            .all(|p| !p.is_empty() && p != "." && p != "..")
}

fn apply_one(
    conn: &mut Connection,
    root_path: &Path,
    root_id: i64,
    item: &PlanItem,
    batch: &mut Option<i64>,
    template: &Template,
) -> Result<(), String> {
    let db = |e: AppError| e.to_string();
    if !safe_rel(&item.from) || !safe_rel(&item.to) {
        return Err("Not a path inside the folder".into());
    }

    // 1. Still the same file, where the plan saw it?
    let row: Option<(String, Option<i64>, bool)> = conn
        .query_row(
            "SELECT rel_path, workspace_id, missing_since IS NOT NULL FROM files
              WHERE id = ?1 AND root_id = ?2",
            params![item.file_id, root_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some((rel_path, ws_now, missing)) = row else {
        return Err("Removed since the plan".into());
    };
    if rel_path != item.from || missing {
        return Err("Moved since the plan".into());
    }
    let from_abs = abs_path(root_path, &item.from);
    let meta = fs::symlink_metadata(&from_abs).map_err(|_| "Not on disk any more".to_string())?;
    if !meta.is_file() {
        return Err("Not a plain file".into());
    }
    if identity::mtime_ms(&meta) != item.mtime || meta.len() as i64 != item.size {
        return Err("Changed since the plan".into());
    }
    if let Some(h) = &item.quick_hash
        && identity::quick_hash(&from_abs).ok().as_ref() != Some(h)
    {
        return Err("Changed since the plan".into());
    }

    // 2. The folder it goes to, made one level at a time and recorded.
    let (dir, name) = split(&item.to);
    let b = ensure_batch(conn, root_id, batch, template).map_err(db)?;
    let mut made = String::new();
    for part in dir.split('/').filter(|p| !p.is_empty()) {
        made = join(&made, part);
        let abs = abs_path(root_path, &made);
        match fs::symlink_metadata(&abs) {
            Ok(m) if m.is_dir() => {}
            Ok(_) => return Err(format!("A file named {made} is in the way")),
            Err(_) => {
                fs::create_dir(&abs).map_err(|e| format!("Couldn't make {made}: {e}"))?;
                conn.execute(
                    "INSERT INTO operations (batch_id, kind, from_path) VALUES (?1, 'mkdir', ?2)",
                    params![b, made],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    // 3. Same disk: a move across disks is a copy and a delete.
    let to_dir_abs = abs_path(root_path, dir);
    if !same_volume(from_abs.parent().unwrap_or(root_path), &to_dir_abs) {
        return Err("The destination is on another disk".into());
    }

    // 4. Never overwrite: number the name until it's free, on disk and in
    //    the database (missing files keep their paths).
    let own = path_key(&item.from);
    let mut to = item.to.clone();
    let mut n = 2;
    while path_key(&to) != own && taken(conn, root_path, root_id, &to)? {
        to = join(dir, &numbered(name, n));
        n += 1;
    }
    if to == item.from {
        return Ok(());
    }
    let to_abs = abs_path(root_path, &to);

    // 5. Move, then record it. If recording fails, move it back.
    fs::rename(&from_abs, &to_abs).map_err(|e| format!("Couldn't move it: {e}"))?;
    let set_ws = (ws_now.is_none() && item.by_rule).then_some(item.workspace_id);
    let recorded = (|| -> rusqlite::Result<()> {
        let tx = conn.transaction()?;
        let (_, new_name) = split(&to);
        tx.execute(
            "UPDATE files SET rel_path = ?2, name = ?3, workspace_id = coalesce(?4, workspace_id)
              WHERE id = ?1",
            params![item.file_id, to, new_name, set_ws],
        )?;
        let kind = if split(&item.from).0 == dir {
            "rename"
        } else {
            "move"
        };
        let after = fs::symlink_metadata(&to_abs).ok();
        tx.execute(
            "INSERT INTO operations (batch_id, kind, from_path, to_path, file_key, file_id,
                                     mtime, quick_hash, set_workspace_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                b,
                kind,
                item.from,
                to,
                after.as_ref().and_then(|m| identity::file_key(&to_abs, m)),
                item.file_id,
                after.as_ref().and_then(identity::mtime_ms),
                item.quick_hash,
                set_ws
            ],
        )?;
        tx.commit()
    })();
    if let Err(e) = recorded {
        let _ = fs::rename(&to_abs, &from_abs);
        return Err(format!("Couldn't record the move: {e}"));
    }
    Ok(())
}

fn taken(conn: &Connection, root_path: &Path, root_id: i64, rel: &str) -> Result<bool, String> {
    if fs::symlink_metadata(abs_path(root_path, rel)).is_ok() {
        return Ok(true);
    }
    conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM files WHERE root_id = ?1 AND lower(rel_path) = ?2)",
        params![root_id, path_key(rel)],
        |r| r.get(0),
    )
    .map_err(|e| e.to_string())
}

#[cfg(unix)]
fn same_volume(a: &Path, b: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    match (fs::metadata(a), fs::metadata(b)) {
        (Ok(x), Ok(y)) => x.dev() == y.dev(),
        _ => false,
    }
}

#[cfg(not(unix))]
fn same_volume(a: &Path, b: &Path) -> bool {
    // Both sit in one root; compare what volume each is on.
    identity::volume_id(a) == identity::volume_id(b)
}

// ---------------------------------------------------------------------- undo

struct Op {
    id: i64,
    kind: String,
    from: String,
    to: Option<String>,
    file_key: Option<String>,
    file_id: Option<i64>,
    mtime: Option<i64>,
    set_ws: Option<i64>,
}

/// Puts a batch back, last operation first. A file that changed or moved
/// since Apply is left where it is and reported; undo can be tried again.
pub fn undo(conn: &mut Connection, batch_id: i64) -> AppResult<UndoReport> {
    let root_id: i64 = conn
        .query_row(
            "SELECT root_id FROM op_batches WHERE id = ?1",
            [batch_id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Batch {batch_id} not found")))?;
    let root = roots::get(conn, root_id)?;
    let root_path = root.path_buf();
    if !roots::is_reachable(&root_path) {
        return Err(AppError::Invalid(format!(
            "{} can't be reached right now",
            root.display_path
        )));
    }

    let ops: Vec<Op> = {
        let mut stmt = conn.prepare(
            "SELECT id, kind, from_path, to_path, file_key, file_id, mtime, set_workspace_id
               FROM operations WHERE batch_id = ?1 AND status = 'done' ORDER BY id DESC",
        )?;
        stmt.query_map([batch_id], |r| {
            Ok(Op {
                id: r.get(0)?,
                kind: r.get(1)?,
                from: r.get(2)?,
                to: r.get(3)?,
                file_key: r.get(4)?,
                file_id: r.get(5)?,
                mtime: r.get(6)?,
                set_ws: r.get(7)?,
            })
        })?
        .collect::<Result<_, _>>()?
    };

    let mut report = UndoReport::default();
    for op in ops {
        let result = match op.kind.as_str() {
            "mkdir" => {
                undo_mkdir(&root_path, &op.from);
                Ok(false)
            }
            "move" | "rename" => undo_move(conn, &root_path, root_id, &op).map(|_| true),
            _ => Ok(false),
        };
        match result {
            Ok(counted) => {
                conn.execute(
                    "UPDATE operations SET status = 'undone' WHERE id = ?1",
                    [op.id],
                )?;
                if counted {
                    report.restored += 1;
                }
            }
            Err(reason) => report.skipped.push(Skipped {
                path: op.to.clone().unwrap_or(op.from.clone()),
                reason,
            }),
        }
    }

    let left: i64 = conn.query_row(
        "SELECT count(*) FROM operations WHERE batch_id = ?1 AND status = 'done' AND kind <> 'mkdir'",
        [batch_id],
        |r| r.get(0),
    )?;
    report.complete = left == 0;
    if report.complete {
        conn.execute(
            "UPDATE op_batches SET status = 'undone', undone_at = datetime('now') WHERE id = ?1",
            [batch_id],
        )?;
    }
    Ok(report)
}

/// Removes a folder Apply made, if nothing else was put in it.
fn undo_mkdir(root_path: &Path, rel: &str) {
    let abs = abs_path(root_path, rel);
    let Ok(entries) = fs::read_dir(&abs) else {
        return;
    };
    let names: Vec<_> = entries.flatten().map(|e| e.file_name()).collect();
    if names.len() == 1 && names[0] == FINDER_CRUMB {
        let _ = fs::remove_file(abs.join(FINDER_CRUMB));
    } else if !names.is_empty() {
        return;
    }
    // remove_dir only removes an empty folder.
    let _ = fs::remove_dir(&abs);
}

fn undo_move(conn: &mut Connection, root_path: &Path, root_id: i64, op: &Op) -> Result<(), String> {
    let Some(to) = &op.to else {
        return Err("Nothing to put back".into());
    };
    let to_abs = abs_path(root_path, to);
    let from_abs = abs_path(root_path, &op.from);
    let meta =
        fs::symlink_metadata(&to_abs).map_err(|_| "Moved or removed since Organize".to_string())?;
    if !meta.is_file() {
        return Err("Moved or removed since Organize".into());
    }
    let key_now = identity::file_key(&to_abs, &meta);
    if (op.file_key.is_some() && key_now != op.file_key) || identity::mtime_ms(&meta) != op.mtime {
        return Err("Changed since Organize".into());
    }
    if fs::symlink_metadata(&from_abs).is_ok() {
        return Err("Something else is at its old place now".into());
    }
    if let Some(parent) = from_abs.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Couldn't make its old folder: {e}"))?;
    }
    fs::rename(&to_abs, &from_abs).map_err(|e| format!("Couldn't move it back: {e}"))?;

    let recorded = (|| -> rusqlite::Result<()> {
        let tx = conn.transaction()?;
        let (_, old_name) = split(&op.from);
        // The row may have been replaced while the file sat at `to`.
        let id: Option<i64> = tx
            .query_row(
                "SELECT id FROM files WHERE root_id = ?1 AND rel_path = ?2",
                params![root_id, to],
                |r| r.get(0),
            )
            .optional()?
            .or(op.file_id);
        if let Some(id) = id {
            tx.execute(
                "UPDATE files SET rel_path = ?2, name = ?3 WHERE id = ?1",
                params![id, op.from, old_name],
            )?;
            if let Some(ws) = op.set_ws {
                tx.execute(
                    "UPDATE files SET workspace_id = NULL WHERE id = ?1 AND workspace_id = ?2",
                    params![id, ws],
                )?;
            }
        }
        tx.commit()
    })();
    if let Err(e) = recorded {
        let _ = fs::rename(&from_abs, &to_abs);
        return Err(format!("Couldn't record it: {e}"));
    }
    Ok(())
}

/// Past batches, newest first, for one folder or all.
pub fn batches(conn: &Connection, root_id: Option<i64>) -> AppResult<Vec<Batch>> {
    let mut stmt = conn.prepare(
        "SELECT b.id, b.root_id, r.path, b.created_at, b.template, b.status, b.undone_at,
                (SELECT count(*) FROM operations o WHERE o.batch_id = b.id AND o.kind IN ('move', 'rename')),
                (SELECT count(*) FROM operations o WHERE o.batch_id = b.id AND o.kind IN ('move', 'rename')
                                                    AND o.status = 'undone')
           FROM op_batches b JOIN roots r ON r.id = b.root_id
          WHERE ?1 IS NULL OR b.root_id = ?1
          ORDER BY b.id DESC LIMIT 50",
    )?;
    let rows = stmt.query_map([root_id], |r| {
        let path: String = r.get(2)?;
        Ok(Batch {
            id: r.get(0)?,
            root_id: r.get(1)?,
            root_name: roots::display_path(&path),
            created_at: r.get(3)?,
            template: r.get(4)?,
            status: r.get(5)?,
            undone_at: r.get(6)?,
            moved: r.get(7)?,
            undone: r.get(8)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}
