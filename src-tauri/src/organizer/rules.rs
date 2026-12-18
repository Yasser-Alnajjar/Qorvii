//! Rules give a workspace and a category to files by name. The highest
//! priority rule that matches wins; on a tie, the oldest.
//!
//! A pattern is a glob without case: `*` is any text, `?` one character.
//! Without a `/` it matches the file name; with one, the path in its folder.

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::{PlanFile, Template, templates};
use crate::error::{AppError, AppResult};
use crate::files::Category;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Rule {
    pub id: i64,
    pub pattern: String,
    pub workspace_id: Option<i64>,
    pub category: Option<Category>,
    pub priority: i64,
    /// A saved template for the files this rule matches.
    pub template_id: Option<i64>,
    /// That template, parsed, for the planner.
    #[serde(skip)]
    pub template: Option<Template>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RuleInput {
    pub pattern: String,
    #[serde(default)]
    pub workspace_id: Option<i64>,
    #[serde(default)]
    pub category: Option<Category>,
    #[serde(default)]
    pub priority: i64,
    #[serde(default)]
    pub template_id: Option<i64>,
}

pub fn list(conn: &Connection) -> AppResult<Vec<Rule>> {
    let mut stmt = conn.prepare(
        "SELECT r.id, r.pattern, r.workspace_id, r.category, r.priority, r.template_id, t.pattern
           FROM rules r LEFT JOIN templates t ON t.id = r.template_id
          ORDER BY r.priority DESC, r.id",
    )?;
    let rows = stmt.query_map([], |r| {
        let category: Option<String> = r.get(3)?;
        Ok(Rule {
            id: r.get(0)?,
            pattern: r.get(1)?,
            workspace_id: r.get(2)?,
            category: category.as_deref().and_then(Category::parse),
            priority: r.get(4)?,
            template_id: r.get(5)?,
            template: r
                .get::<_, Option<String>>(6)?
                .and_then(|t| Template::parse(&t).ok()),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get(conn: &Connection, id: i64) -> AppResult<Rule> {
    list(conn)?
        .into_iter()
        .find(|r| r.id == id)
        .ok_or_else(|| AppError::NotFound(format!("Rule {id} not found")))
}

fn clean(conn: &Connection, input: &RuleInput) -> AppResult<String> {
    let pattern = input.pattern.trim().replace('\\', "/");
    if pattern.is_empty() {
        return Err(AppError::Invalid(
            "Type a pattern, such as *invoice*".into(),
        ));
    }
    if pattern.chars().count() > 200 {
        return Err(AppError::Invalid("The pattern is too long".into()));
    }
    if input.workspace_id.is_none() && input.category.is_none() && input.template_id.is_none() {
        return Err(AppError::Invalid(
            "Choose a workspace, a category, a template or any mix".into(),
        ));
    }
    if let Some(ws) = input.workspace_id {
        let ok: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = ?1)",
            [ws],
            |r| r.get(0),
        )?;
        if !ok {
            return Err(AppError::NotFound(format!("Workspace {ws} not found")));
        }
    }
    if let Some(t) = input.template_id {
        templates::ensure_exists(conn, t)?;
    }
    Ok(pattern)
}

pub fn create(conn: &Connection, input: RuleInput) -> AppResult<Rule> {
    let pattern = clean(conn, &input)?;
    conn.execute(
        "INSERT INTO rules (pattern, workspace_id, category, priority, template_id) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            pattern,
            input.workspace_id,
            input.category.map(Category::as_str),
            input.priority,
            input.template_id
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, input: RuleInput) -> AppResult<Rule> {
    let pattern = clean(conn, &input)?;
    let n = conn.execute(
        "UPDATE rules SET pattern = ?2, workspace_id = ?3, category = ?4, priority = ?5, template_id = ?6 WHERE id = ?1",
        params![
            id,
            pattern,
            input.workspace_id,
            input.category.map(Category::as_str),
            input.priority,
            input.template_id
        ],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("Rule {id} not found")));
    }
    get(conn, id)
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute("DELETE FROM rules WHERE id = ?1", [id])?;
    Ok(())
}

/// The rule for a file: rules come sorted, so the first match wins.
pub fn matching<'a>(rules: &'a [Rule], f: &PlanFile) -> Option<&'a Rule> {
    rules.iter().find(|r| {
        let subject = if r.pattern.contains('/') {
            &f.rel_path
        } else {
            &f.name
        };
        glob(&r.pattern, subject)
    })
}

/// Case-insensitive glob with `*` and `?`.
pub fn glob(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.to_lowercase().chars().collect();
    let t: Vec<char> = text.to_lowercase().chars().collect();
    let (mut pi, mut ti) = (0, 0);
    let mut star: Option<(usize, usize)> = None;
    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star = Some((pi, ti));
            pi += 1;
        } else if let Some((sp, st)) = star {
            pi = sp + 1;
            ti = st + 1;
            star = Some((sp, st + 1));
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}
