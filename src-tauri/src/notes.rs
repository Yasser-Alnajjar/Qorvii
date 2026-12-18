//! Notes: Markdown text or a diagram, one table, one `body` column.
//!
//! A diagram's body is the JSON of an Excalidraw scene; the backend only
//! checks that it is JSON and not too big, the canvas owns its shape. The
//! list returns summaries (no body) so a long list stays light.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Deserializer, Serialize};

use crate::error::{AppError, AppResult};

pub const TITLE_MAX: usize = 200;
pub const MARKDOWN_MAX: usize = 2 * 1024 * 1024;
pub const DIAGRAM_MAX: usize = 20 * 1024 * 1024;
const PREVIEW_CHARS: usize = 140;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, rmcp::schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Markdown,
    Diagram,
}

impl Kind {
    fn as_str(self) -> &'static str {
        match self {
            Kind::Markdown => "markdown",
            Kind::Diagram => "diagram",
        }
    }

    fn parse(s: &str) -> rusqlite::Result<Self> {
        match s {
            "markdown" => Ok(Kind::Markdown),
            "diagram" => Ok(Kind::Diagram),
            _ => Err(rusqlite::Error::InvalidColumnType(
                1,
                "kind".into(),
                rusqlite::types::Type::Text,
            )),
        }
    }

    fn max(self) -> usize {
        match self {
            Kind::Markdown => MARKDOWN_MAX,
            Kind::Diagram => DIAGRAM_MAX,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub kind: Kind,
    pub body: String,
    /// The workspace it belongs to, if any.
    pub workspace_id: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

/// A note without its body. `preview` is the first words of a Markdown note.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NoteSummary {
    pub id: i64,
    pub title: String,
    pub kind: Kind,
    pub preview: String,
    pub workspace_id: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewNote {
    pub title: String,
    pub kind: Kind,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub workspace_id: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct NotePatch {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    /// `Some(None)` takes the note out of its workspace; absent leaves it.
    #[serde(default, deserialize_with = "present")]
    pub workspace_id: Option<Option<i64>>,
}

/// A field that is there, even as `null`, becomes `Some(..)`.
fn present<'de, T: Deserialize<'de>, D: Deserializer<'de>>(
    d: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(d).map(Some)
}

const SELECT: &str =
    "SELECT id, title, kind, body, workspace_id, created_at, updated_at FROM notes";

fn from_row(r: &Row) -> rusqlite::Result<Note> {
    Ok(Note {
        id: r.get(0)?,
        title: r.get(1)?,
        kind: Kind::parse(&r.get::<_, String>(2)?)?,
        body: r.get(3)?,
        workspace_id: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

/// Every note, most recently changed first.
pub fn list(conn: &Connection) -> AppResult<Vec<NoteSummary>> {
    let mut stmt = conn.prepare(
        "SELECT id, title, kind,
                CASE kind WHEN 'markdown' THEN substr(body, 1, 600) ELSE '' END,
                created_at, updated_at, workspace_id
           FROM notes ORDER BY updated_at DESC, id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(NoteSummary {
            id: r.get(0)?,
            title: r.get(1)?,
            kind: Kind::parse(&r.get::<_, String>(2)?)?,
            preview: preview(&r.get::<_, String>(3)?),
            created_at: r.get(4)?,
            updated_at: r.get(5)?,
            workspace_id: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Notes whose title (or, for Markdown, text) contains `query`, newest first.
/// Without a query it is every note. `kind` narrows to one kind.
pub fn search(
    conn: &Connection,
    query: Option<&str>,
    kind: Option<Kind>,
    limit: usize,
) -> AppResult<Vec<NoteSummary>> {
    let like = query.map(str::trim).filter(|q| !q.is_empty()).map(|q| {
        format!(
            "%{}%",
            q.replace('\\', "\\\\")
                .replace('%', "\\%")
                .replace('_', "\\_")
        )
    });
    let mut stmt = conn.prepare(
        "SELECT id, title, kind,
                CASE kind WHEN 'markdown' THEN substr(body, 1, 600) ELSE '' END,
                created_at, updated_at, workspace_id
           FROM notes
          WHERE (?1 IS NULL OR title LIKE ?1 ESCAPE '\\'
                 OR (kind = 'markdown' AND body LIKE ?1 ESCAPE '\\'))
            AND (?2 IS NULL OR kind = ?2)
          ORDER BY updated_at DESC, id DESC
          LIMIT ?3",
    )?;
    let rows = stmt.query_map(params![like, kind.map(Kind::as_str), limit as i64], |r| {
        Ok(NoteSummary {
            id: r.get(0)?,
            title: r.get(1)?,
            kind: Kind::parse(&r.get::<_, String>(2)?)?,
            preview: preview(&r.get::<_, String>(3)?),
            created_at: r.get(4)?,
            updated_at: r.get(5)?,
            workspace_id: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Note> {
    conn.query_row(&format!("{SELECT} WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Note {id} not found")))
}

pub fn create(conn: &mut Connection, input: NewNote) -> AppResult<Note> {
    let title = clean_title(&input.title)?;
    let body = clean_body(input.kind, input.body.unwrap_or_default())?;
    if let Some(ws) = input.workspace_id {
        check_workspace(conn, ws)?;
    }
    conn.execute(
        "INSERT INTO notes (title, kind, body, workspace_id) VALUES (?1, ?2, ?3, ?4)",
        params![title, input.kind.as_str(), body, input.workspace_id],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &mut Connection, id: i64, patch: NotePatch) -> AppResult<Note> {
    let tx = conn.transaction()?;
    let current = get(&tx, id)?;
    let title = patch.title.as_deref().map(clean_title).transpose()?;
    let body = patch
        .body
        .map(|b| clean_body(current.kind, b))
        .transpose()?;
    if let Some(Some(ws)) = patch.workspace_id {
        check_workspace(&tx, ws)?;
    }
    // Moving a note between workspaces is filing, not editing: it keeps its
    // place in the "recently changed" order.
    if title.is_some() || body.is_some() {
        tx.execute(
            "UPDATE notes SET title = ?1, body = ?2, updated_at = datetime('now') WHERE id = ?3",
            params![
                title.unwrap_or(current.title),
                body.unwrap_or(current.body),
                id
            ],
        )?;
    }
    if let Some(ws) = patch.workspace_id {
        tx.execute(
            "UPDATE notes SET workspace_id = ?1 WHERE id = ?2",
            params![ws, id],
        )?;
    }
    tx.commit()?;
    get(conn, id)
}

fn check_workspace(conn: &Connection, id: i64) -> AppResult<()> {
    let found = conn
        .query_row("SELECT 1 FROM workspaces WHERE id = ?1", [id], |_| Ok(()))
        .optional()?;
    found.ok_or_else(|| AppError::NotFound(format!("Workspace {id} not found")))
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM notes WHERE id = ?1", [id])? == 0 {
        return Err(AppError::NotFound(format!("Note {id} not found")));
    }
    Ok(())
}

fn clean_title(raw: &str) -> AppResult<String> {
    let t = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() {
        return Err(AppError::Invalid("A note needs a title".into()));
    }
    if t.chars().count() > TITLE_MAX {
        return Err(AppError::Invalid(format!(
            "A title can be at most {TITLE_MAX} characters"
        )));
    }
    Ok(t)
}

fn clean_body(kind: Kind, body: String) -> AppResult<String> {
    if body.len() > kind.max() {
        return Err(AppError::Invalid(format!(
            "This note is too big (at most {} MB)",
            kind.max() / (1024 * 1024)
        )));
    }
    if kind == Kind::Diagram
        && !body.is_empty()
        && serde_json::from_str::<serde::de::IgnoredAny>(&body).is_err()
    {
        return Err(AppError::Invalid("A diagram must be valid JSON".into()));
    }
    Ok(body)
}

/// The first words of the text, with Markdown marks and line breaks dropped.
fn preview(body: &str) -> String {
    let text: String = body
        .lines()
        .map(|l| l.trim().trim_start_matches(['#', '>', '-', '*', ' ']))
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    text.chars().take(PREVIEW_CHARS).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn conn() -> Connection {
        Db::open_in_memory().unwrap().into_connection()
    }

    fn new(title: &str, kind: Kind, body: Option<&str>) -> NewNote {
        NewNote {
            title: title.into(),
            kind,
            body: body.map(Into::into),
            workspace_id: None,
        }
    }

    #[test]
    fn search_matches_title_and_markdown_text_but_not_diagram_json() {
        let mut c = conn();
        create(
            &mut c,
            new("Roadmap", Kind::Markdown, Some("ship the 100% thing")),
        )
        .unwrap();
        create(&mut c, new("Ideas", Kind::Markdown, Some("nothing here"))).unwrap();
        create(
            &mut c,
            new("Roadmap board", Kind::Diagram, Some("{\"x\":\"ship\"}")),
        )
        .unwrap();
        let hit = |q: Option<&str>, k| search(&c, q, k, 50).unwrap().len();
        assert_eq!(hit(Some("roadmap"), None), 2);
        assert_eq!(hit(Some("ship"), None), 1); // body of the diagram is not searched
        assert_eq!(hit(Some("100%"), None), 1);
        assert_eq!(hit(Some("%"), None), 1); // a literal percent, not a wildcard
        assert_eq!(hit(None, Some(Kind::Diagram)), 1);
        assert_eq!(hit(None, None), 3);
        assert_eq!(search(&c, None, None, 2).unwrap().len(), 2);
    }

    #[test]
    fn creates_and_reads_back_both_kinds() {
        let mut c = conn();
        let md = create(&mut c, new("  Plan   A ", Kind::Markdown, Some("# Hi"))).unwrap();
        assert_eq!(md.title, "Plan A");
        assert_eq!(md.kind, Kind::Markdown);
        let d = create(&mut c, new("Flow", Kind::Diagram, None)).unwrap();
        assert_eq!(d.body, "");
        assert_eq!(get(&c, md.id).unwrap().body, "# Hi");
    }

    #[test]
    fn a_title_is_required() {
        let mut c = conn();
        let e = create(&mut c, new("   ", Kind::Markdown, None)).unwrap_err();
        assert_eq!(e.kind(), "invalid");
    }

    #[test]
    fn a_diagram_must_be_json_but_markdown_may_be_anything() {
        let mut c = conn();
        assert!(create(&mut c, new("d", Kind::Diagram, Some("{not json"))).is_err());
        assert!(create(&mut c, new("d", Kind::Diagram, Some(r#"{"elements":[]}"#))).is_ok());
        assert!(create(&mut c, new("m", Kind::Markdown, Some("{not json"))).is_ok());
    }

    #[test]
    fn update_changes_only_what_is_given() {
        let mut c = conn();
        let n = create(&mut c, new("a", Kind::Markdown, Some("one"))).unwrap();
        let t = update(
            &mut c,
            n.id,
            NotePatch {
                title: Some("b".into()),
                body: None,
                workspace_id: None,
            },
        )
        .unwrap();
        assert_eq!((t.title.as_str(), t.body.as_str()), ("b", "one"));
        let b = update(
            &mut c,
            n.id,
            NotePatch {
                title: None,
                body: Some("two".into()),
                workspace_id: None,
            },
        )
        .unwrap();
        assert_eq!((b.title.as_str(), b.body.as_str()), ("b", "two"));
        assert_eq!(
            update(&mut c, 99, NotePatch::default()).unwrap_err().kind(),
            "not_found"
        );
    }

    #[test]
    fn list_has_previews_without_bodies_and_newest_first() {
        let mut c = conn();
        let a = create(
            &mut c,
            new("a", Kind::Markdown, Some("# Title\n\n- some *text*")),
        )
        .unwrap();
        let d = create(&mut c, new("d", Kind::Diagram, Some(r#"{"elements":[]}"#))).unwrap();
        c.execute(
            "UPDATE notes SET updated_at = '2000-01-01 00:00:00' WHERE id = ?1",
            [a.id],
        )
        .unwrap();
        let l = list(&c).unwrap();
        assert_eq!(l.iter().map(|n| n.id).collect::<Vec<_>>(), vec![d.id, a.id]);
        assert_eq!(l[0].preview, "");
        assert_eq!(l[1].preview, "Title some *text*");
    }

    #[test]
    fn delete_removes_and_reports_missing() {
        let mut c = conn();
        let n = create(&mut c, new("a", Kind::Markdown, None)).unwrap();
        delete(&c, n.id).unwrap();
        assert_eq!(delete(&c, n.id).unwrap_err().kind(), "not_found");
    }

    fn workspace(c: &Connection, name: &str) -> i64 {
        c.execute("INSERT INTO workspaces (name) VALUES (?1)", [name])
            .unwrap();
        c.last_insert_rowid()
    }

    #[test]
    fn a_note_can_join_a_workspace_and_leave_it() {
        let mut c = conn();
        let ws = workspace(&c, "Orbit");
        let n = create(&mut c, new("a", Kind::Markdown, Some("one"))).unwrap();
        assert_eq!(n.workspace_id, None);

        let joined = update(
            &mut c,
            n.id,
            NotePatch {
                workspace_id: Some(Some(ws)),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(joined.workspace_id, Some(ws));
        assert_eq!(joined.updated_at, n.updated_at, "filing is not editing");
        assert_eq!(list(&c).unwrap()[0].workspace_id, Some(ws));

        // A patch that doesn't mention it leaves it alone.
        let kept = update(
            &mut c,
            n.id,
            NotePatch {
                title: Some("b".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(kept.workspace_id, Some(ws));

        let left = update(
            &mut c,
            n.id,
            NotePatch {
                workspace_id: Some(None),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(left.workspace_id, None);
    }

    #[test]
    fn patch_tells_null_from_absent() {
        let absent: NotePatch = serde_json::from_str(r#"{"title":"x"}"#).unwrap();
        assert_eq!(absent.workspace_id, None);
        let null: NotePatch = serde_json::from_str(r#"{"workspace_id":null}"#).unwrap();
        assert_eq!(null.workspace_id, Some(None));
        let set: NotePatch = serde_json::from_str(r#"{"workspace_id":4}"#).unwrap();
        assert_eq!(set.workspace_id, Some(Some(4)));
    }

    #[test]
    fn an_unknown_workspace_is_refused() {
        let mut c = conn();
        let n = create(&mut c, new("a", Kind::Markdown, None)).unwrap();
        let e = update(
            &mut c,
            n.id,
            NotePatch {
                workspace_id: Some(Some(999)),
                ..Default::default()
            },
        )
        .unwrap_err();
        assert_eq!(e.kind(), "not_found");
        let mut input = new("b", Kind::Markdown, None);
        input.workspace_id = Some(999);
        assert_eq!(create(&mut c, input).unwrap_err().kind(), "not_found");
    }

    #[test]
    fn deleting_a_workspace_keeps_its_notes() {
        let mut c = conn();
        let ws = workspace(&c, "Orbit");
        let mut input = new("a", Kind::Markdown, None);
        input.workspace_id = Some(ws);
        let n = create(&mut c, input).unwrap();
        assert_eq!(n.workspace_id, Some(ws));
        c.execute("DELETE FROM workspaces WHERE id = ?1", [ws])
            .unwrap();
        assert_eq!(get(&c, n.id).unwrap().workspace_id, None);
    }

    #[test]
    fn kind_is_constrained_in_the_table() {
        let c = conn();
        assert!(
            c.execute("INSERT INTO notes (title, kind) VALUES ('x', 'sheet')", [])
                .is_err()
        );
    }
}
