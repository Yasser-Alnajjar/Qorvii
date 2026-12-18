//! A library of named templates. A rule or a workspace can use one; the
//! planner picks rule template, then workspace template, then the general one.

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::Template;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SavedTemplate {
    pub id: i64,
    pub name: String,
    pub pattern: String,
    /// Rules and workspaces that use it.
    pub used_by: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TemplateInput {
    pub name: String,
    pub pattern: String,
}

pub fn list(conn: &Connection) -> AppResult<Vec<SavedTemplate>> {
    let mut stmt = conn.prepare(
        "SELECT t.id, t.name, t.pattern,
                (SELECT count(*) FROM rules r WHERE r.template_id = t.id)
              + (SELECT count(*) FROM workspaces w WHERE w.template_id = t.id)
           FROM templates t ORDER BY t.name COLLATE NOCASE, t.id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SavedTemplate {
            id: r.get(0)?,
            name: r.get(1)?,
            pattern: r.get(2)?,
            used_by: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get(conn: &Connection, id: i64) -> AppResult<SavedTemplate> {
    list(conn)?
        .into_iter()
        .find(|t| t.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Template {id} not found")))
}

/// The trimmed name and the checked pattern text.
fn clean(
    conn: &Connection,
    input: &TemplateInput,
    except: Option<i64>,
) -> AppResult<(String, String)> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Invalid("Give the template a name".into()));
    }
    if name.chars().count() > 60 {
        return Err(AppError::Invalid("The name is too long".into()));
    }
    let taken: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM templates WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2)",
        params![name, except],
        |r| r.get(0),
    )?;
    if taken {
        return Err(AppError::Invalid(format!(
            "A template called “{name}” already exists"
        )));
    }
    let pattern = Template::parse(&input.pattern)?.text().to_string();
    Ok((name, pattern))
}

pub fn create(conn: &Connection, input: TemplateInput) -> AppResult<SavedTemplate> {
    let (name, pattern) = clean(conn, &input, None)?;
    conn.execute(
        "INSERT INTO templates (name, pattern) VALUES (?1, ?2)",
        params![name, pattern],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: TemplateInput) -> AppResult<SavedTemplate> {
    let (name, pattern) = clean(conn, &input, Some(id))?;
    let n = conn.execute(
        "UPDATE templates SET name = ?2, pattern = ?3 WHERE id = ?1",
        params![id, name, pattern],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("Template {id} not found")));
    }
    get(conn, id)
}

/// Rules and workspaces that used it go back to the general template.
pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM templates WHERE id = ?1", [id])?;
    Ok(())
}

pub fn ensure_exists(conn: &Connection, id: i64) -> AppResult<()> {
    let ok: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM templates WHERE id = ?1)",
        [id],
        |r| r.get(0),
    )?;
    if ok {
        Ok(())
    } else {
        Err(AppError::NotFound(format!("Template {id} not found")))
    }
}
