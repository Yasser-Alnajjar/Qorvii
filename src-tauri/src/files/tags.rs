//! Free tags on files. A tag's name is unique without regard to case and keeps
//! the casing it was first typed with. A tag no file uses is removed.
//! `files_fts.tags` follows every change so search finds files by tag.

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::assign::clean_ids;
use super::ensure_files_exist;
use crate::error::{AppError, AppResult};

pub const TAG_MAX: usize = 40;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TagCount {
    pub name: String,
    pub count: i64,
}

/// Trimmed, inner spaces collapsed, at most `TAG_MAX` characters.
pub fn clean_tag(raw: &str) -> AppResult<String> {
    let name = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        return Err(AppError::Invalid("A tag can't be empty".into()));
    }
    if name.chars().count() > TAG_MAX {
        return Err(AppError::Invalid(format!(
            "A tag can be at most {TAG_MAX} characters"
        )));
    }
    if name.chars().any(char::is_control) {
        return Err(AppError::Invalid(
            "A tag can't contain control characters".into(),
        ));
    }
    Ok(name)
}

/// Puts the tag on these files. Returns the tag's stored name, which may
/// differ in case from what was typed when the tag already exists.
pub fn add(conn: &mut Connection, ids: &[i64], raw: &str) -> AppResult<String> {
    let name = clean_tag(raw)?;
    let ids = clean_ids(ids)?;
    let tx = conn.transaction()?;
    ensure_files_exist(&tx, &ids)?;
    let existing: Option<(i64, String)> = tx
        .query_row(
            "SELECT id, name FROM tags WHERE name = ?1 COLLATE NOCASE",
            [&name],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (tag_id, stored) = match existing {
        Some(t) => t,
        None => {
            tx.execute("INSERT INTO tags (name) VALUES (?1)", [&name])?;
            (tx.last_insert_rowid(), name)
        }
    };
    {
        let mut link =
            tx.prepare("INSERT OR IGNORE INTO file_tags (file_id, tag_id) VALUES (?1, ?2)")?;
        for id in &ids {
            if link.execute(params![id, tag_id])? > 0 {
                refresh_fts(&tx, *id)?;
            }
        }
    }
    tx.commit()?;
    Ok(stored)
}

/// Takes the tag off these files. Unknown tags are fine: nothing changes.
pub fn remove(conn: &mut Connection, ids: &[i64], raw: &str) -> AppResult<()> {
    let ids = clean_ids(ids)?;
    let tx = conn.transaction()?;
    let tag_id: Option<i64> = tx
        .query_row(
            "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
            [raw.trim()],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(tag_id) = tag_id {
        {
            let mut unlink =
                tx.prepare("DELETE FROM file_tags WHERE file_id = ?1 AND tag_id = ?2")?;
            for id in &ids {
                if unlink.execute(params![id, tag_id])? > 0 {
                    refresh_fts(&tx, *id)?;
                }
            }
        }
        tx.execute(
            "DELETE FROM tags WHERE id = ?1
               AND NOT EXISTS (SELECT 1 FROM file_tags WHERE tag_id = ?1)",
            [tag_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Every tag with how many files carry it, most used first.
pub fn list(conn: &Connection) -> AppResult<Vec<TagCount>> {
    let mut stmt = conn.prepare(
        "SELECT t.name, count(ft.file_id) AS n
           FROM tags t JOIN file_tags ft ON ft.tag_id = t.id
          GROUP BY t.id
          ORDER BY n DESC, t.name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(TagCount {
            name: r.get(0)?,
            count: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn refresh_fts(conn: &Connection, file_id: i64) -> AppResult<()> {
    conn.prepare_cached(
        "UPDATE files_fts SET tags = coalesce(
            (SELECT group_concat(t.name, ' ') FROM file_tags ft JOIN tags t ON t.id = ft.tag_id
              WHERE ft.file_id = ?1), '')
          WHERE rowid = ?1",
    )?
    .execute([file_id])?;
    Ok(())
}
