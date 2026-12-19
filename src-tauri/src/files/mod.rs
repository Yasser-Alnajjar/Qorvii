//! The files the indexer found, as the UI lists them: filtered, sorted and
//! paged, with their workspace, tags and pin. Labels live in the database
//! only; nothing here touches the disk.

pub mod assign;
pub mod category;
pub mod pins;
pub mod tags;

#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

use rusqlite::types::Value;
use rusqlite::{Connection, OptionalExtension, Row, params, params_from_iter};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::indexer::roots::display_path;
use crate::indexer::scan::abs_path;
pub use category::Category;

/// The most rows one page may ask for.
pub const PAGE_MAX: i64 = 1000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FileRow {
    pub id: i64,
    pub root_id: i64,
    /// `/`-separated, relative to the root.
    pub rel_path: String,
    pub name: String,
    pub ext: Option<String>,
    pub category: Category,
    pub size: i64,
    /// Milliseconds since the epoch.
    pub mtime: Option<i64>,
    /// Absolute path on disk.
    pub path: String,
    /// The folder the file is in, with the home folder shown as `~`.
    pub location: String,
    pub workspace_id: Option<i64>,
    /// Sorted by name.
    pub tags: Vec<String>,
    pub pinned: bool,
    pub missing_since: Option<String>,
    /// Whether the file's root can be reached right now.
    pub online: bool,
}

/// Which files to list. Every field that is set narrows the list.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Filter {
    pub workspace_id: Option<i64>,
    pub root_id: Option<i64>,
    /// With `root_id`: only the files directly in this folder, not in its
    /// subfolders. Empty for the root itself.
    pub rel_dir: Option<String>,
    pub category: Option<Category>,
    /// A tag name, matched without regard to case.
    pub tag: Option<String>,
    /// Text to look for in the file name or its path, without regard to case.
    pub query: Option<String>,
    pub pinned: bool,
    /// Files that can't be found right now; the UI shows them faded.
    pub hide_missing: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SortKey {
    Name,
    #[default]
    Modified,
    Size,
    Location,
}

#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(default)]
pub struct Sort {
    pub key: SortKey,
    pub desc: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Page {
    /// How many files match, across all pages.
    pub total: i64,
    pub rows: Vec<FileRow>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CategoryCount {
    pub category: Category,
    pub count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Facets {
    /// Every file the filter matches, whatever its category.
    pub total: i64,
    /// Only categories that have files, in `Category::ALL` order.
    pub categories: Vec<CategoryCount>,
    /// Of those, how many can't be found right now.
    pub missing: i64,
}

const SELECT: &str = "
    SELECT f.id, f.root_id, f.rel_path, f.name, f.ext, f.category, f.size, f.mtime,
           r.path, f.workspace_id, f.missing_since, r.online,
           (SELECT group_concat(t.name, char(31) ORDER BY t.name COLLATE NOCASE)
              FROM file_tags ft JOIN tags t ON t.id = ft.tag_id
             WHERE ft.file_id = f.id),
           EXISTS (SELECT 1 FROM pins p WHERE p.file_id = f.id)
    FROM files f JOIN roots r ON r.id = f.root_id";

fn from_row(r: &Row) -> rusqlite::Result<FileRow> {
    let root_path: String = r.get(8)?;
    let rel_path: String = r.get(2)?;
    let category: String = r.get(5)?;
    let tags: Option<String> = r.get(12)?;
    let abs = abs_path(Path::new(&root_path), &rel_path);
    let parent = abs.parent().unwrap_or(Path::new(&root_path));
    Ok(FileRow {
        id: r.get(0)?,
        root_id: r.get(1)?,
        name: r.get(3)?,
        ext: r.get(4)?,
        category: Category::parse(&category).unwrap_or(Category::Other),
        size: r.get(6)?,
        mtime: r.get(7)?,
        path: abs.to_string_lossy().into_owned(),
        location: display_path(&parent.to_string_lossy()),
        workspace_id: r.get(9)?,
        missing_since: r.get(10)?,
        online: r.get::<_, i64>(11)? != 0,
        tags: tags
            .map(|t| t.split('\u{1f}').map(str::to_string).collect())
            .unwrap_or_default(),
        pinned: r.get::<_, i64>(13)? != 0,
        rel_path,
    })
}

/// `WHERE …` for a filter, with its parameters. `with_category` is off for
/// facets, which count every category.
fn where_clause(filter: &Filter, with_category: bool) -> (String, Vec<Value>) {
    let mut clauses: Vec<&str> = Vec::new();
    let mut params: Vec<Value> = Vec::new();
    if let Some(ws) = filter.workspace_id {
        clauses.push("f.workspace_id = ?");
        params.push(ws.into());
    }
    if let Some(root) = filter.root_id {
        clauses.push("f.root_id = ?");
        params.push(root.into());
    }
    if let Some(dir) = filter.rel_dir.as_deref() {
        if dir.is_empty() {
            clauses.push("instr(f.rel_path, '/') = 0");
        } else {
            let prefix = format!("{dir}/");
            clauses.push("substr(f.rel_path, 1, ?) = ? AND instr(substr(f.rel_path, ?), '/') = 0");
            let len = prefix.chars().count() as i64;
            params.push(len.into());
            params.push(prefix.into());
            params.push((len + 1).into());
        }
    }
    if with_category && let Some(c) = filter.category {
        clauses.push("f.category = ?");
        params.push(c.as_str().to_string().into());
    }
    if let Some(tag) = filter
        .tag
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
    {
        clauses.push(
            "EXISTS (SELECT 1 FROM file_tags ft JOIN tags t ON t.id = ft.tag_id
                      WHERE ft.file_id = f.id AND t.name = ? COLLATE NOCASE)",
        );
        params.push(tag.to_string().into());
    }
    if let Some(q) = filter
        .query
        .as_deref()
        .map(str::trim)
        .filter(|q| !q.is_empty())
    {
        let escaped = q
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        clauses.push("(f.name LIKE ? ESCAPE '\\' OR f.rel_path LIKE ? ESCAPE '\\')");
        let pattern = format!("%{escaped}%");
        params.push(pattern.clone().into());
        params.push(pattern.into());
    }
    if filter.pinned {
        clauses.push("EXISTS (SELECT 1 FROM pins p WHERE p.file_id = f.id)");
    }
    if filter.hide_missing {
        clauses.push("f.missing_since IS NULL");
    }
    let sql = if clauses.is_empty() {
        String::new()
    } else {
        format!(" WHERE {}", clauses.join(" AND "))
    };
    (sql, params)
}

fn order_by(sort: Sort) -> String {
    let dir = if sort.desc { "DESC" } else { "ASC" };
    // Missing files always sink to the bottom, where the UI fades them.
    let key = match sort.key {
        SortKey::Name => format!("f.name COLLATE NOCASE {dir}"),
        SortKey::Modified => format!("f.mtime IS NULL, f.mtime {dir}"),
        SortKey::Size => format!("f.size {dir}"),
        SortKey::Location => {
            format!("r.path COLLATE NOCASE {dir}, f.rel_path COLLATE NOCASE {dir}")
        }
    };
    format!(" ORDER BY f.missing_since IS NOT NULL, {key}, f.id {dir}")
}

/// One page of files that match `filter`, plus how many match in all.
pub fn query(
    conn: &Connection,
    filter: &Filter,
    sort: Sort,
    offset: i64,
    limit: i64,
) -> AppResult<Page> {
    if offset < 0 || !(1..=PAGE_MAX).contains(&limit) {
        return Err(AppError::Invalid(format!(
            "Ask for 1 to {PAGE_MAX} files from offset 0 or more"
        )));
    }
    let (where_sql, mut params) = where_clause(filter, true);
    let total: i64 = conn.query_row(
        &format!("SELECT count(*) FROM files f{where_sql}"),
        params_from_iter(params.iter()),
        |r| r.get(0),
    )?;
    params.push(limit.into());
    params.push(offset.into());
    // Sort ids only, then load the page's rows: the tag and pin columns would
    // otherwise be computed for every file before sorting.
    let sql = format!(
        "SELECT f.id FROM files f JOIN roots r ON r.id = f.root_id{where_sql}{} LIMIT ? OFFSET ?",
        order_by(sort)
    );
    let ids: Vec<i64> = conn
        .prepare(&sql)?
        .query_map(params_from_iter(params.iter()), |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(Page {
        total,
        rows: get_many(conn, &ids)?,
    })
}

/// How many files sit directly in one folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DirCount {
    pub root_id: i64,
    /// `/`-separated, relative to the root. Empty for the root itself.
    pub rel_dir: String,
    pub count: i64,
    /// Of those, how many are missing.
    pub missing: i64,
}

/// Every folder that holds files matching `filter`, with its direct file
/// count, for the folder tree. Sorted by root, then path.
pub fn dirs(conn: &Connection, filter: &Filter) -> AppResult<Vec<DirCount>> {
    let (where_sql, params) = where_clause(filter, true);
    let mut stmt = conn.prepare(&format!(
        "SELECT f.root_id, f.rel_path, f.missing_since IS NOT NULL FROM files f{where_sql}"
    ))?;
    let mut counts: std::collections::BTreeMap<(i64, String), (i64, i64)> = Default::default();
    let rows = stmt.query_map(params_from_iter(params.iter()), |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, bool>(2)?,
        ))
    })?;
    for row in rows {
        let (root_id, rel, missing) = row?;
        let dir = rel.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
        let entry = counts.entry((root_id, dir.to_string())).or_default();
        entry.0 += 1;
        entry.1 += i64::from(missing);
    }
    Ok(counts
        .into_iter()
        .map(|((root_id, rel_dir), (count, missing))| DirCount {
            root_id,
            rel_dir,
            count,
            missing,
        })
        .collect())
}

/// Counts per category for the category chips. Ignores `filter.category`.
pub fn facets(conn: &Connection, filter: &Filter) -> AppResult<Facets> {
    let (where_sql, params) = where_clause(filter, false);
    let mut stmt = conn.prepare(&format!(
        "SELECT f.category, count(*), coalesce(sum(f.missing_since IS NOT NULL), 0)
           FROM files f{where_sql} GROUP BY f.category"
    ))?;
    let mut missing = 0;
    let mut counts: Vec<(Category, i64)> = stmt
        .query_map(params_from_iter(params.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
            ))
        })?
        .map(|r| {
            r.map(|(c, n, m)| {
                missing += m;
                (Category::parse(&c).unwrap_or(Category::Other), n)
            })
        })
        .collect::<Result<_, _>>()?;
    counts.sort_by_key(|(c, _)| Category::ALL.iter().position(|a| a == c));
    // Unknown text maps to Other, so merge any duplicates.
    let mut categories: Vec<CategoryCount> = Vec::new();
    for (category, count) in counts {
        match categories.last_mut() {
            Some(last) if last.category == category => last.count += count,
            _ => categories.push(CategoryCount { category, count }),
        }
    }
    Ok(Facets {
        total: categories.iter().map(|c| c.count).sum(),
        categories,
        missing,
    })
}

pub fn get(conn: &Connection, id: i64) -> AppResult<FileRow> {
    conn.query_row(&format!("{SELECT} WHERE f.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("File {id} not found")))
}

/// Rows for these ids, in the order given. Unknown ids are left out.
pub fn get_many(conn: &Connection, ids: &[i64]) -> AppResult<Vec<FileRow>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let marks = vec!["?"; ids.len()].join(",");
    let mut stmt = conn.prepare(&format!("{SELECT} WHERE f.id IN ({marks})"))?;
    let mut rows: Vec<FileRow> = stmt
        .query_map(params_from_iter(ids.iter()), from_row)?
        .collect::<Result<_, _>>()?;
    let order: std::collections::HashMap<i64, usize> =
        ids.iter().enumerate().map(|(i, &id)| (id, i)).collect();
    rows.sort_by_key(|r| order[&r.id]);
    Ok(rows)
}

/// The file's path on disk, if it's there now. For Open and Reveal.
pub fn existing_path(conn: &Connection, id: i64) -> AppResult<PathBuf> {
    let row = get(conn, id)?;
    if !row.online {
        return Err(AppError::NotFound(format!(
            "{} is on a folder that can't be reached right now",
            row.name
        )));
    }
    let path = PathBuf::from(&row.path);
    if row.missing_since.is_some() || !path.exists() {
        return Err(AppError::NotFound(format!(
            "{} isn't where Qorvii last saw it",
            row.name
        )));
    }
    Ok(path)
}

/// A folder inside a root (`rel_dir` empty for the root itself), if it's
/// there now. For opening a folder from search.
pub fn existing_dir(conn: &Connection, root_id: i64, rel_dir: &str) -> AppResult<PathBuf> {
    let rel_dir = assign::clean_rel_dir(rel_dir)?;
    let root = crate::indexer::roots::get(conn, root_id)?;
    if !root.online {
        return Err(AppError::NotFound(format!(
            "{} can't be reached right now",
            root.display_path
        )));
    }
    let path = abs_path(&root.path_buf(), &rel_dir);
    if !path.is_dir() {
        return Err(AppError::NotFound(format!(
            "{} isn't there anymore",
            display_path(&path.to_string_lossy())
        )));
    }
    Ok(path)
}

/// Drops the rows of files that are missing, with their tags, pin and
/// workspace. Only missing files: a file that is still there is never
/// forgotten (it would come straight back on the next scan). Nothing on
/// disk is touched. Returns how many rows went.
pub fn forget(conn: &mut Connection, ids: &[i64]) -> AppResult<usize> {
    let tx = conn.transaction()?;
    let mut n = 0;
    {
        let mut stmt =
            tx.prepare_cached("DELETE FROM files WHERE id = ?1 AND missing_since IS NOT NULL")?;
        for &id in ids {
            n += stmt.execute([id])?;
        }
    }
    tx.commit()?;
    Ok(n)
}

/// Forgets every missing file, in one folder or in all of them.
pub fn forget_missing(conn: &Connection, root_id: Option<i64>) -> AppResult<usize> {
    Ok(conn.execute(
        "DELETE FROM files WHERE missing_since IS NOT NULL AND (?1 IS NULL OR root_id = ?1)",
        [root_id],
    )?)
}

/// Forgets every missing file that `filter` matches (its category is
/// ignored, like the counts beside the chips). Returns how many.
pub fn forget_matching(conn: &Connection, filter: &Filter) -> AppResult<usize> {
    let (where_sql, params) = where_clause(filter, false);
    let cond = if where_sql.is_empty() {
        " WHERE f.missing_since IS NOT NULL".to_string()
    } else {
        format!("{where_sql} AND f.missing_since IS NOT NULL")
    };
    Ok(conn.execute(
        &format!("DELETE FROM files WHERE id IN (SELECT f.id FROM files f{cond})"),
        params_from_iter(params.iter()),
    )?)
}

/// Forgets the missing files in one folder and everything under it
/// (`rel_dir` empty means the whole root). Files that are still there stay.
pub fn forget_in_dir(conn: &Connection, root_id: i64, rel_dir: &str) -> AppResult<usize> {
    let dir = assign::clean_rel_dir(rel_dir)?;
    Ok(conn.execute(
        "DELETE FROM files
          WHERE root_id = ?1 AND missing_since IS NOT NULL
            AND (?2 = '' OR substr(rel_path, 1, length(?2) + 1) = ?2 || '/')",
        params![root_id, dir],
    )?)
}

pub(crate) fn ensure_files_exist(conn: &Connection, ids: &[i64]) -> AppResult<()> {
    let mut stmt = conn.prepare_cached("SELECT 1 FROM files WHERE id = ?1")?;
    for &id in ids {
        if !stmt.exists([id])? {
            return Err(AppError::NotFound(format!("File {id} not found")));
        }
    }
    Ok(())
}

pub(crate) fn ensure_workspace(conn: &Connection, id: i64) -> AppResult<()> {
    let found = conn
        .query_row("SELECT 1 FROM workspaces WHERE id = ?1", [id], |_| Ok(()))
        .optional()?;
    found.ok_or_else(|| AppError::NotFound(format!("Workspace {id} not found")))
}
