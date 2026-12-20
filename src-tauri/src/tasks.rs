//! Tasks: every task belongs to a workspace, and goes with it when the
//! workspace is deleted.
//!
//! `sort` orders tasks inside their status, so a Kanban view can be added
//! later on the same rows: status is the column, sort the place in it.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Deserializer, Serialize};

use crate::error::{AppError, AppResult};

pub const TITLE_MAX: usize = 300;
pub const NOTES_MAX: usize = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, rmcp::schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Todo,
    InProgress,
    Done,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Status::Todo => "todo",
            Status::InProgress => "in_progress",
            Status::Done => "done",
        }
    }

    fn parse(s: &str) -> rusqlite::Result<Self> {
        match s {
            "todo" => Ok(Status::Todo),
            "in_progress" => Ok(Status::InProgress),
            "done" => Ok(Status::Done),
            _ => Err(rusqlite::Error::InvalidColumnType(
                0,
                "status".into(),
                rusqlite::types::Type::Text,
            )),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub status: Status,
    /// 1 = Low, 2 = Medium, 3 = High.
    pub priority: i64,
    pub workspace_id: i64,
    /// `YYYY-MM-DD`
    pub due: Option<String>,
    /// `HH:MM`, only with a `due` date.
    pub due_time: Option<String>,
    pub notes: Option<String>,
    /// The place inside its status, from 1.
    pub sort: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewTask {
    pub title: String,
    #[serde(default)]
    pub priority: Option<i64>,
    pub workspace_id: i64,
    #[serde(default)]
    pub due: Option<String>,
    #[serde(default)]
    pub due_time: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
}

/// Only the fields that are present change. For the nullable ones, `null`
/// clears the value and leaving the field out keeps it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct TaskPatch {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub priority: Option<i64>,
    /// Moves the task to another workspace.
    #[serde(default)]
    pub workspace_id: Option<i64>,
    #[serde(default, deserialize_with = "present")]
    pub due: Option<Option<String>>,
    #[serde(default, deserialize_with = "present")]
    pub due_time: Option<Option<String>>,
    #[serde(default, deserialize_with = "present")]
    pub notes: Option<Option<String>>,
}

/// A field that is there, even as `null`, becomes `Some(..)`.
fn present<'de, T: Deserialize<'de>, D: Deserializer<'de>>(
    d: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(d).map(Some)
}

const SELECT: &str = "SELECT id, title, status, priority, workspace_id, due, due_time, notes, sort,
                             created_at, updated_at
                        FROM tasks";

fn from_row(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        title: r.get(1)?,
        status: Status::parse(&r.get::<_, String>(2)?)?,
        priority: r.get(3)?,
        workspace_id: r.get(4)?,
        due: r.get(5)?,
        due_time: r.get(6)?,
        notes: r.get(7)?,
        sort: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

/// Every task, by status (in progress, todo, done), then sort.
/// A personal list is small, so the UI filters and counts it itself.
pub fn list(conn: &Connection) -> AppResult<Vec<Task>> {
    let mut stmt = conn.prepare(&format!(
        "{SELECT} ORDER BY CASE status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END,
                  sort, id"
    ))?;
    Ok(stmt.query_map([], from_row)?.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Task> {
    conn.query_row(&format!("{SELECT} WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Task {id} not found")))
}

/// Adds a task as Todo, at the end of the Todo list.
pub fn create(conn: &mut Connection, input: NewTask) -> AppResult<Task> {
    let title = clean_title(&input.title)?;
    let priority = clean_priority(input.priority.unwrap_or(2))?;
    let due = input.due.as_deref().map(clean_due).transpose()?.flatten();
    let due_time = clean_time(input.due_time.as_deref(), due.is_some())?;
    let notes = clean_notes(input.notes)?;
    let tx = conn.transaction()?;
    crate::files::ensure_workspace(&tx, input.workspace_id)?;
    tx.execute(
        "INSERT INTO tasks (title, status, priority, workspace_id, due, due_time, notes, sort)
         VALUES (?1, 'todo', ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            title,
            priority,
            input.workspace_id,
            due,
            due_time,
            notes,
            next_sort(&tx, Status::Todo)?
        ],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get(conn, id)
}

pub fn update(conn: &mut Connection, id: i64, patch: TaskPatch) -> AppResult<Task> {
    let title = patch.title.as_deref().map(clean_title).transpose()?;
    let priority = patch.priority.map(clean_priority).transpose()?;
    let due = match &patch.due {
        Some(Some(d)) => Some(clean_due(d)?),
        Some(None) => Some(None),
        None => None,
    };
    let notes = patch.notes.map(clean_notes).transpose()?;

    let tx = conn.transaction()?;
    let current = get(&tx, id)?;
    // The time that results: the patch's, else the kept one; no date, no time.
    let new_due = match &due {
        Some(d) => d.clone(),
        None => current.due.clone(),
    };
    let new_time = match &patch.due_time {
        Some(t) => clean_time(t.as_deref(), new_due.is_some())?,
        None if new_due.is_some() => current.due_time.clone(),
        None => None,
    };
    if new_time != current.due_time {
        tx.execute(
            "UPDATE tasks SET due_time = ?1 WHERE id = ?2",
            params![new_time, id],
        )?;
    }
    if let Some(title) = title {
        tx.execute(
            "UPDATE tasks SET title = ?1 WHERE id = ?2",
            params![title, id],
        )?;
    }
    if let Some(p) = priority {
        tx.execute(
            "UPDATE tasks SET priority = ?1 WHERE id = ?2",
            params![p, id],
        )?;
    }
    if let Some(ws) = patch.workspace_id {
        crate::files::ensure_workspace(&tx, ws)?;
        tx.execute(
            "UPDATE tasks SET workspace_id = ?1 WHERE id = ?2",
            params![ws, id],
        )?;
    }
    if let Some(due) = due {
        tx.execute("UPDATE tasks SET due = ?1 WHERE id = ?2", params![due, id])?;
    }
    if let Some(notes) = notes {
        tx.execute(
            "UPDATE tasks SET notes = ?1 WHERE id = ?2",
            params![notes, id],
        )?;
    }
    // A task that changes status goes to the end of its new list.
    if let Some(status) = patch.status
        && status != current.status
    {
        tx.execute(
            "UPDATE tasks SET status = ?1, sort = ?2 WHERE id = ?3",
            params![status.as_str(), next_sort(&tx, status)?, id],
        )?;
    }
    tx.execute(
        "UPDATE tasks SET updated_at = datetime('now') WHERE id = ?1",
        [id],
    )?;
    tx.commit()?;
    get(conn, id)
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM tasks WHERE id = ?1", [id])? == 0 {
        return Err(AppError::NotFound(format!("Task {id} not found")));
    }
    Ok(())
}

/// Deletes every Done task in a workspace. Returns how many.
pub fn clear_done(conn: &Connection, workspace_id: i64) -> AppResult<usize> {
    Ok(conn.execute(
        "DELETE FROM tasks WHERE status = 'done' AND workspace_id = ?1",
        [workspace_id],
    )?)
}

/// Sets the order inside one status: `ids` in their new order, all of them
/// in that status. Tasks of that status left out keep their place after
/// the ones given.
pub fn reorder(conn: &mut Connection, status: Status, ids: &[i64]) -> AppResult<()> {
    let tx = conn.transaction()?;
    let mut seen = std::collections::HashSet::new();
    for id in ids {
        if !seen.insert(*id) {
            return Err(AppError::Invalid(format!("Task {id} is listed twice")));
        }
        let s = get(&tx, *id)?.status;
        if s != status {
            return Err(AppError::Invalid(format!(
                "Task {id} isn't in {}",
                status.as_str()
            )));
        }
    }
    let rest: Vec<i64> = tx
        .prepare("SELECT id FROM tasks WHERE status = ?1 ORDER BY sort, id")?
        .query_map([status.as_str()], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?
        .into_iter()
        .filter(|id| !seen.contains(id))
        .collect();
    {
        let mut set = tx.prepare("UPDATE tasks SET sort = ?1 WHERE id = ?2")?;
        for (i, id) in ids.iter().chain(rest.iter()).enumerate() {
            set.execute(params![i as i64 + 1, id])?;
        }
    }
    tx.commit()?;
    Ok(())
}

fn next_sort(conn: &Connection, status: Status) -> AppResult<i64> {
    Ok(conn.query_row(
        "SELECT coalesce(max(sort), 0) + 1 FROM tasks WHERE status = ?1",
        [status.as_str()],
        |r| r.get(0),
    )?)
}

fn clean_title(raw: &str) -> AppResult<String> {
    let t = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() {
        return Err(AppError::Invalid("A task needs a title".into()));
    }
    if t.chars().count() > TITLE_MAX {
        return Err(AppError::Invalid(format!(
            "A title can be at most {TITLE_MAX} characters"
        )));
    }
    Ok(t)
}

fn clean_priority(p: i64) -> AppResult<i64> {
    if (1..=3).contains(&p) {
        Ok(p)
    } else {
        Err(AppError::Invalid(
            "Priority is 1 (Low), 2 (Medium) or 3 (High)".into(),
        ))
    }
}

/// `YYYY-MM-DD`, a real calendar date. An empty string means no date.
pub fn clean_due(raw: &str) -> AppResult<Option<String>> {
    let s = raw.trim();
    if s.is_empty() {
        return Ok(None);
    }
    let bad = || AppError::Invalid(format!("“{s}” isn't a date like 2026-12-31"));
    let parts: Vec<&str> = s.split('-').collect();
    if parts.len() != 3
        || parts[0].len() != 4
        || parts[1].len() != 2
        || parts[2].len() != 2
        || !s.chars().all(|c| c.is_ascii_digit() || c == '-')
    {
        return Err(bad());
    }
    let (y, m, d): (i64, u32, u32) = (
        parts[0].parse().map_err(|_| bad())?,
        parts[1].parse().map_err(|_| bad())?,
        parts[2].parse().map_err(|_| bad())?,
    );
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return Err(bad()),
    };
    if d == 0 || d > days || y < 1900 {
        return Err(bad());
    }
    Ok(Some(s.to_string()))
}

/// `HH:MM`, 24-hour. Empty or missing means no time. A time needs a date.
fn clean_time(raw: Option<&str>, has_due: bool) -> AppResult<Option<String>> {
    let s = raw.map(str::trim).unwrap_or("");
    if s.is_empty() {
        return Ok(None);
    }
    let bad = || AppError::Invalid(format!("“{s}” isn't a time like 14:30"));
    let (h, m) = s.split_once(':').ok_or_else(bad)?;
    if h.len() != 2 || m.len() != 2 || !(h.chars().chain(m.chars())).all(|c| c.is_ascii_digit()) {
        return Err(bad());
    }
    let (h, m): (u32, u32) = (h.parse().map_err(|_| bad())?, m.parse().map_err(|_| bad())?);
    if h > 23 || m > 59 {
        return Err(bad());
    }
    if !has_due {
        return Err(AppError::Invalid("A time needs a due date".into()));
    }
    Ok(Some(s.to_string()))
}

fn clean_notes(raw: Option<String>) -> AppResult<Option<String>> {
    let Some(n) = raw else { return Ok(None) };
    let n = n.trim().to_string();
    if n.chars().count() > NOTES_MAX {
        return Err(AppError::Invalid(format!(
            "Notes can be at most {NOTES_MAX} characters"
        )));
    }
    Ok((!n.is_empty()).then_some(n))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use crate::workspaces::{self, NewWorkspace};

    /// A database with one workspace, id 1, that `new` puts tasks in.
    fn conn() -> Connection {
        let c = Db::open_in_memory().unwrap().into_connection();
        c.execute("INSERT INTO workspaces (id, name) VALUES (1, 'Home')", [])
            .unwrap();
        c
    }

    fn new(title: &str) -> NewTask {
        NewTask {
            title: title.into(),
            priority: None,
            workspace_id: 1,
            due: None,
            due_time: None,
            notes: None,
        }
    }

    #[test]
    fn due_time_needs_a_date_and_follows_it() {
        let mut c = conn();
        let mut n = new("a");
        n.due_time = Some("09:30".into());
        assert_eq!(create(&mut c, n).unwrap_err().kind(), "invalid");
        let mut n = new("a");
        n.due = Some("2026-12-20".into());
        n.due_time = Some("09:30".into());
        let t = create(&mut c, n).unwrap();
        assert_eq!(t.due_time.as_deref(), Some("09:30"));
        // Changing the date keeps the time.
        let t = update(
            &mut c,
            t.id,
            TaskPatch {
                due: Some(Some("2026-12-21".into())),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(t.due_time.as_deref(), Some("09:30"));
        for bad in ["24:00", "9:30", "12:60", "noon"] {
            let p = TaskPatch {
                due_time: Some(Some(bad.into())),
                ..Default::default()
            };
            assert!(update(&mut c, t.id, p).is_err(), "{bad}");
        }
        // Clearing the date clears the time.
        let t = update(
            &mut c,
            t.id,
            TaskPatch {
                due: Some(None),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!((t.due, t.due_time), (None, None));
    }

    fn titles(c: &Connection) -> Vec<String> {
        list(c).unwrap().into_iter().map(|t| t.title).collect()
    }

    #[test]
    fn create_defaults_and_validates() {
        let mut c = conn();
        let t = create(&mut c, new("  Renew   warranty ")).unwrap();
        assert_eq!(t.title, "Renew warranty");
        assert_eq!(t.status, Status::Todo);
        assert_eq!(t.priority, 2);
        assert_eq!(t.sort, 1);
        assert_eq!(create(&mut c, new("b")).unwrap().sort, 2);

        assert_eq!(create(&mut c, new("   ")).unwrap_err().kind(), "invalid");
        let mut bad = new("x");
        bad.priority = Some(4);
        assert_eq!(create(&mut c, bad).unwrap_err().kind(), "invalid");
        let mut bad = new("x");
        bad.workspace_id = 99;
        assert_eq!(create(&mut c, bad).unwrap_err().kind(), "not_found");
        let mut ok = new("x");
        ok.due = Some("".into());
        assert_eq!(create(&mut c, ok).unwrap().due, None);
    }

    #[test]
    fn due_dates_must_be_real() {
        for ok in ["2026-12-31", "2028-02-29", "2000-02-29"] {
            assert_eq!(clean_due(ok).unwrap().as_deref(), Some(ok));
        }
        for bad in [
            "2026-13-01",
            "2026-02-29",
            "1900-02-29",
            "2026-1-1",
            "26-01-01",
            "2026-00-10",
            "2026-04-31",
            "tomorrow",
            "2026-12-3x",
        ] {
            assert!(clean_due(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn status_accepts_only_three_values() {
        let p: Result<TaskPatch, _> = serde_json::from_value(serde_json::json!({
            "status": "blocked"
        }));
        assert!(p.is_err());
        let p: TaskPatch = serde_json::from_value(serde_json::json!({
            "status": "in_progress"
        }))
        .unwrap();
        assert_eq!(p.status, Some(Status::InProgress));
        let c = conn();
        assert!(
            c.execute(
                "INSERT INTO tasks (title, status) VALUES ('x', 'blocked')",
                []
            )
            .is_err()
        );
    }

    #[test]
    fn patch_tells_null_from_missing() {
        let p: TaskPatch = serde_json::from_value(serde_json::json!({ "due": null })).unwrap();
        assert_eq!(p.due, Some(None));
        assert_eq!(p.workspace_id, None);
        let p: TaskPatch =
            serde_json::from_value(serde_json::json!({ "workspace_id": 3 })).unwrap();
        assert_eq!(p.workspace_id, Some(3));
        // A new task must name its workspace.
        assert!(serde_json::from_value::<NewTask>(serde_json::json!({ "title": "x" })).is_err());
    }

    #[test]
    fn status_changes_move_to_the_end_of_the_new_list() {
        let mut c = conn();
        let a = create(&mut c, new("a")).unwrap();
        let b = create(&mut c, new("b")).unwrap();
        let p = |s| TaskPatch {
            status: Some(s),
            ..Default::default()
        };
        let a2 = update(&mut c, a.id, p(Status::InProgress)).unwrap();
        assert_eq!((a2.status, a2.sort), (Status::InProgress, 1));
        let b2 = update(&mut c, b.id, p(Status::InProgress)).unwrap();
        assert_eq!(b2.sort, 2);
        assert_eq!(titles(&c), vec!["a", "b"]);
        // The same status again changes nothing.
        assert_eq!(update(&mut c, b.id, p(Status::InProgress)).unwrap().sort, 2);
    }

    #[test]
    fn update_sets_and_clears_fields() {
        let mut c = conn();
        let ws = workspaces::create(
            &mut c,
            NewWorkspace {
                name: "Falcon".into(),
                color: None,
                env: vec![],
            },
        )
        .unwrap()
        .id;
        let t = create(&mut c, new("a")).unwrap();
        let t = update(
            &mut c,
            t.id,
            TaskPatch {
                title: Some("b".into()),
                priority: Some(3),
                workspace_id: Some(ws),
                due: Some(Some("2026-12-20".into())),
                notes: Some(Some("note".into())),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(
            (
                t.title.as_str(),
                t.priority,
                t.workspace_id,
                t.due.as_deref()
            ),
            ("b", 3, ws, Some("2026-12-20"))
        );
        let t = update(
            &mut c,
            t.id,
            TaskPatch {
                due: Some(None),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!((t.workspace_id, t.due), (ws, None));
        assert_eq!(t.notes.as_deref(), Some("note"));
        assert_eq!(
            update(&mut c, 999, TaskPatch::default())
                .unwrap_err()
                .kind(),
            "not_found"
        );
    }

    #[test]
    fn deleting_a_workspace_deletes_its_tasks() {
        let mut c = conn();
        let ws = workspaces::create(
            &mut c,
            NewWorkspace {
                name: "Falcon".into(),
                color: None,
                env: vec![],
            },
        )
        .unwrap()
        .id;
        let mut n = new("a");
        n.workspace_id = ws;
        let t = create(&mut c, n).unwrap();
        let other = create(&mut c, new("b")).unwrap();
        c.execute("DELETE FROM workspaces WHERE id = ?1", [ws])
            .unwrap();
        assert_eq!(get(&c, t.id).unwrap_err().kind(), "not_found");
        assert!(get(&c, other.id).is_ok());
        let told: i64 = c
            .query_row(
                "SELECT count(*) FROM sync_deleted WHERE kind = 'task'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(told, 1);
    }

    #[test]
    fn delete_clear_done_and_reorder() {
        let mut c = conn();
        let ids: Vec<i64> = ["a", "b", "c", "d"]
            .iter()
            .map(|t| create(&mut c, new(t)).unwrap().id)
            .collect();
        reorder(&mut c, Status::Todo, &[ids[2], ids[0]]).unwrap();
        assert_eq!(titles(&c), vec!["c", "a", "b", "d"]);
        assert_eq!(
            reorder(&mut c, Status::Todo, &[ids[0], ids[0]])
                .unwrap_err()
                .kind(),
            "invalid"
        );
        update(
            &mut c,
            ids[1],
            TaskPatch {
                status: Some(Status::Done),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(
            reorder(&mut c, Status::Todo, &[ids[1]]).unwrap_err().kind(),
            "invalid"
        );
        assert_eq!(clear_done(&c, 2).unwrap(), 0, "only the given workspace");
        assert_eq!(clear_done(&c, 1).unwrap(), 1);
        delete(&c, ids[3]).unwrap();
        assert_eq!(delete(&c, ids[3]).unwrap_err().kind(), "not_found");
        assert_eq!(titles(&c), vec!["c", "a"]);
    }
}
