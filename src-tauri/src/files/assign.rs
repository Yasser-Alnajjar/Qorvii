//! Putting files in a workspace, one by one or a whole folder at a time.
//!
//! Linking a folder labels the files in it now, and the database labels files
//! that appear there later (see migration 0004). A deeper link wins over a
//! shallower one, so `~/Work` can belong to one workspace and `~/Work/Orbit`
//! to another.
//!
//! Every added folder belongs to at least one workspace: removing the last
//! link of a folder is refused (remove the folder instead), and a file taken
//! out of a workspace goes back to the one its folder is linked to.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::{ensure_files_exist, ensure_workspace};
use crate::error::{AppError, AppResult};
use crate::indexer::roots::{self, display_path};
use crate::indexer::scan::{abs_path, rel_path_of};

/// The most files one call may label.
pub const IDS_MAX: usize = 10_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LinkedFolder {
    pub id: i64,
    pub workspace_id: i64,
    pub root_id: i64,
    /// `/`-separated, relative to the root; empty for the whole root.
    pub rel_dir: String,
    pub path: String,
    pub display_path: String,
    /// Files in the folder that carry this workspace.
    pub file_count: i64,
}

/// SQL true when `f.rel_path` is inside the folder `?dir` (its own parameter
/// number), the whole root when `?dir` is empty.
fn under(dir: &str) -> String {
    format!("({dir} = '' OR substr(f.rel_path, 1, length({dir}) + 1) = {dir} || '/')")
}

/// SQL true when a link deeper than `?dir` holds `f`, so `f` follows that one.
fn held_deeper(root: &str, dir: &str) -> String {
    format!(
        "EXISTS (SELECT 1 FROM workspace_folders d
                  WHERE d.root_id = {root} AND length(d.rel_dir) > length({dir})
                    AND (d.rel_dir = '' OR substr(f.rel_path, 1, length(d.rel_dir) + 1) = d.rel_dir || '/'))"
    )
}

/// SQL for the workspace of the deepest link that holds `f`, or NULL.
const DEEPEST_LINK: &str = "(SELECT u.workspace_id FROM workspace_folders u
                             WHERE u.root_id = f.root_id
                               AND (u.rel_dir = '' OR substr(f.rel_path, 1, length(u.rel_dir) + 1) = u.rel_dir || '/')
                             ORDER BY length(u.rel_dir) DESC LIMIT 1)";

/// Gives the files of a root that have no workspace the one of the deepest
/// link they are in.
pub fn relabel_unowned(conn: &Connection, root_id: i64) -> AppResult<usize> {
    Ok(conn.execute(
        &format!(
            "UPDATE files AS f SET workspace_id = {DEEPEST_LINK}
              WHERE f.root_id = ?1 AND f.workspace_id IS NULL"
        ),
        [root_id],
    )?)
}

/// Refuses to remove the last link of a root: a folder must belong to a workspace.
fn ensure_not_last_link(conn: &Connection, root_id: i64) -> AppResult<()> {
    let links: i64 = conn.query_row(
        "SELECT count(*) FROM workspace_folders WHERE root_id = ?1",
        [root_id],
        |r| r.get(0),
    )?;
    if links <= 1 {
        return Err(AppError::Invalid(
            "A folder must belong to a workspace. Remove the folder from Qorvii instead.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn clean_ids(ids: &[i64]) -> AppResult<Vec<i64>> {
    if ids.len() > IDS_MAX {
        return Err(AppError::Invalid(format!(
            "Choose at most {IDS_MAX} files at a time"
        )));
    }
    let mut ids = ids.to_vec();
    ids.sort_unstable();
    ids.dedup();
    Ok(ids)
}

/// Sets the workspace of these files; `None` gives them back the workspace
/// of the folder they are in. Returns how many changed.
pub fn assign_files(
    conn: &mut Connection,
    ids: &[i64],
    workspace_id: Option<i64>,
) -> AppResult<usize> {
    let ids = clean_ids(ids)?;
    let tx = conn.transaction()?;
    if let Some(ws) = workspace_id {
        ensure_workspace(&tx, ws)?;
    }
    ensure_files_exist(&tx, &ids)?;
    let mut n = 0;
    {
        let mut stmt = tx.prepare(&format!(
            "UPDATE files AS f SET workspace_id = coalesce(?2, {DEEPEST_LINK})
              WHERE f.id = ?1 AND f.workspace_id IS NOT coalesce(?2, {DEEPEST_LINK})"
        ))?;
        for id in &ids {
            n += stmt.execute(params![id, workspace_id])?;
        }
    }
    tx.commit()?;
    Ok(n)
}

/// `/`-separated, without leading or trailing slashes; rejects `.` and `..`.
pub fn clean_rel_dir(raw: &str) -> AppResult<String> {
    let raw = raw.replace('\\', "/");
    let parts: Vec<&str> = raw.split('/').filter(|p| !p.is_empty()).collect();
    if parts.iter().any(|p| *p == "." || *p == "..") {
        return Err(AppError::Invalid(format!("“{raw}” isn't a folder path")));
    }
    Ok(parts.join("/"))
}

/// Links a folder to a workspace and labels the files in it, except those a
/// deeper link holds. With `None`, removes the link at this folder and clears
/// the label from the same files. Returns how many files changed.
pub fn assign_folder(
    conn: &mut Connection,
    root_id: i64,
    rel_dir: &str,
    workspace_id: Option<i64>,
) -> AppResult<usize> {
    let rel_dir = clean_rel_dir(rel_dir)?;
    let tx = conn.transaction()?;
    if !roots::exists(&tx, root_id)? {
        return Err(AppError::NotFound(format!("Folder {root_id} not found")));
    }
    match workspace_id {
        Some(ws) => {
            ensure_workspace(&tx, ws)?;
            tx.execute(
                "INSERT INTO workspace_folders (workspace_id, root_id, rel_dir) VALUES (?1, ?2, ?3)
                 ON CONFLICT (root_id, rel_dir) DO UPDATE SET workspace_id = excluded.workspace_id",
                params![ws, root_id, rel_dir],
            )?;
        }
        None => {
            let linked_here = tx
                .prepare("SELECT 1 FROM workspace_folders WHERE root_id = ?1 AND rel_dir = ?2")?
                .exists(params![root_id, rel_dir])?;
            if linked_here {
                ensure_not_last_link(&tx, root_id)?;
            }
            tx.execute(
                "DELETE FROM workspace_folders WHERE root_id = ?1 AND rel_dir = ?2",
                params![root_id, rel_dir],
            )?;
        }
    }
    // Unlinked (`None`), the files follow the next link up.
    let n = tx.execute(
        &format!(
            "UPDATE files AS f SET workspace_id = coalesce(?3, {DEEPEST_LINK})
              WHERE f.root_id = ?1 AND {} AND NOT {} AND f.workspace_id IS NOT coalesce(?3, {DEEPEST_LINK})",
            under("?2"),
            held_deeper("?1", "?2")
        ),
        params![root_id, rel_dir, workspace_id],
    )?;
    tx.commit()?;
    Ok(n)
}

/// Removes a link. Its files that carry its workspace fall back to the next
/// link up, or to no workspace. Returns how many files changed.
pub fn unlink_folder(conn: &mut Connection, link_id: i64) -> AppResult<usize> {
    let tx = conn.transaction()?;
    let link: Option<(i64, i64, String)> = tx
        .query_row(
            "SELECT workspace_id, root_id, rel_dir FROM workspace_folders WHERE id = ?1",
            [link_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let (ws, root_id, rel_dir) =
        link.ok_or_else(|| AppError::NotFound(format!("Linked folder {link_id} not found")))?;
    ensure_not_last_link(&tx, root_id)?;
    tx.execute("DELETE FROM workspace_folders WHERE id = ?1", [link_id])?;
    let n = tx.execute(
        &format!(
            "UPDATE files AS f SET workspace_id = (
                SELECT u.workspace_id FROM workspace_folders u
                 WHERE u.root_id = f.root_id
                   AND (u.rel_dir = '' OR substr(f.rel_path, 1, length(u.rel_dir) + 1) = u.rel_dir || '/')
                 ORDER BY length(u.rel_dir) DESC LIMIT 1)
              WHERE f.root_id = ?1 AND {} AND NOT {} AND f.workspace_id = ?3",
            under("?2"),
            held_deeper("?1", "?2")
        ),
        params![root_id, rel_dir, ws],
    )?;
    tx.commit()?;
    Ok(n)
}

pub fn linked_folders(conn: &Connection, workspace_id: i64) -> AppResult<Vec<LinkedFolder>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT wf.id, wf.workspace_id, wf.root_id, wf.rel_dir, r.path,
                (SELECT count(*) FROM files f
                  WHERE f.root_id = wf.root_id AND f.workspace_id = wf.workspace_id
                    AND f.missing_since IS NULL AND {})
           FROM workspace_folders wf JOIN roots r ON r.id = wf.root_id
          WHERE wf.workspace_id = ?1
          ORDER BY r.path COLLATE NOCASE, wf.rel_dir COLLATE NOCASE",
        under("wf.rel_dir")
    ))?;
    let rows = stmt.query_map([workspace_id], |r| {
        let root_path: String = r.get(4)?;
        let rel_dir: String = r.get(3)?;
        let path = abs_path(Path::new(&root_path), &rel_dir)
            .to_string_lossy()
            .into_owned();
        Ok(LinkedFolder {
            id: r.get(0)?,
            workspace_id: r.get(1)?,
            root_id: r.get(2)?,
            display_path: display_path(&path),
            path,
            rel_dir,
            file_count: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Links a folder picked on disk. A folder inside an added root is linked
/// there; any other folder is added as a new root first. Returns the link and,
/// when a root was added, its id so the caller can start the scan.
pub fn link_path(
    conn: &mut Connection,
    workspace_id: i64,
    path: &str,
) -> AppResult<(LinkedFolder, Option<i64>)> {
    ensure_workspace(conn, workspace_id)?;
    let path = roots::normalize(Path::new(path.trim()))?;
    let containing = roots::list(conn)?
        .into_iter()
        .find(|r| path.starts_with(r.path_buf()));
    let (root_id, rel_dir, added) = match containing {
        Some(root) => {
            let rel = rel_path_of(&root.path_buf(), &path)
                .ok_or_else(|| AppError::Invalid("The folder's path isn't valid text".into()))?;
            (root.id, rel, None)
        }
        None => {
            let root = roots::add(conn, &path.to_string_lossy())?;
            (root.id, String::new(), Some(root.id))
        }
    };
    assign_folder(conn, root_id, &rel_dir, Some(workspace_id))?;
    let link = linked_folders(conn, workspace_id)?
        .into_iter()
        .find(|l| l.root_id == root_id && l.rel_dir == rel_dir)
        .ok_or_else(|| AppError::Internal("The new link wasn't saved".into()))?;
    Ok((link, added))
}
