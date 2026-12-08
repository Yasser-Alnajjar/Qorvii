//! Pinned files: the ones kept at hand, in the order they were pinned.
//! A pin goes away with its file.

use rusqlite::Connection;

use super::{FileRow, ensure_files_exist, get_many};
use crate::error::AppResult;

/// Pins a file at the end of the list. Pinning twice changes nothing.
pub fn add(conn: &mut Connection, file_id: i64) -> AppResult<()> {
    ensure_files_exist(conn, &[file_id])?;
    conn.execute(
        "INSERT OR IGNORE INTO pins (file_id, sort)
         VALUES (?1, (SELECT coalesce(max(sort), 0) + 1 FROM pins))",
        [file_id],
    )?;
    Ok(())
}

pub fn remove(conn: &mut Connection, file_id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM pins WHERE file_id = ?1", [file_id])?;
    Ok(())
}

/// Every pinned file, in pin order.
pub fn list(conn: &Connection) -> AppResult<Vec<FileRow>> {
    let ids: Vec<i64> = conn
        .prepare("SELECT file_id FROM pins WHERE file_id IS NOT NULL ORDER BY sort, id")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    get_many(conn, &ids)
}
