//! An MCP server over stdio, so AI tools on the same machine (Claude Code,
//! Claude Desktop, Cursor…) can read and add to Qorvii: notes, diagrams and
//! tasks.
//!
//! The tool launches `qorvii-mcp` itself and talks to it over stdin/stdout,
//! so there is no port, no account and nothing hosted. It opens the same
//! SQLite file as the app (WAL mode, so both can run together) and calls the
//! same functions the app's commands call, so the rules (title and size
//! limits, due-date checks) are the app's own, not a copy.
//!
//! stdout carries the protocol: anything else must go to stderr.

pub mod diagram;
pub mod presence;

use std::path::PathBuf;

use rmcp::{
    ErrorData, ServerHandler, ServiceExt,
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router,
    transport::stdio,
};
use serde::{Deserialize, Serialize};

use crate::db::{self, Db};
use crate::error::AppError;
use crate::notes::{self, Kind, NewNote, NotePatch};
use crate::tasks::{self, NewTask, Status, TaskPatch};
use crate::workspaces;

const LIST_LIMIT: usize = 100;

/// Where the app keeps its data, unless told otherwise. This is the folder
/// Tauri uses for the app identifier in `tauri.conf.json`.
pub fn default_data_dir() -> Option<PathBuf> {
    const ID: &str = "com.yasseralnajjar.qorvii";
    let var = |k: &str| {
        std::env::var_os(k)
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
    };
    if cfg!(target_os = "macos") {
        var("HOME").map(|h| h.join("Library/Application Support").join(ID))
    } else if cfg!(windows) {
        var("APPDATA").map(|a| a.join(ID))
    } else {
        var("XDG_DATA_HOME")
            .or_else(|| var("HOME").map(|h| h.join(".local/share")))
            .map(|d| d.join(ID))
    }
}

struct Options {
    data_dir: Option<PathBuf>,
    read_only: bool,
}

fn parse_args(args: impl Iterator<Item = String>) -> Result<Options, String> {
    let mut opts = Options {
        data_dir: None,
        read_only: false,
    };
    let mut args = args;
    while let Some(a) = args.next() {
        match a.as_str() {
            "--read-only" => opts.read_only = true,
            "--data-dir" => {
                let v = args.next().ok_or("--data-dir needs a folder")?;
                opts.data_dir = Some(PathBuf::from(v));
            }
            other => return Err(format!("Unknown option “{other}”")),
        }
    }
    Ok(opts)
}

const USAGE: &str = "\
An MCP server (stdio) for the Qorvii app: `qorvii --mcp` or `qorvii-mcp`

Options:
  --read-only        Only read; every tool that adds or changes something is refused
  --data-dir <dir>   Use another Qorvii data folder (default: the app's own)

Add it to an AI tool, for example:
  claude mcp add -s user qorvii -- /path/to/qorvii --mcp";

/// Runs the server until the AI tool closes the pipe. Returns the exit code.
pub fn run() -> i32 {
    run_with(std::env::args().skip(1).collect())
}

/// The same, with the options given: the app's own binary calls this for
/// `qorvii --mcp [options]`, so nothing extra has to ship with the app.
pub fn run_with(args: Vec<String>) -> i32 {
    if args.iter().any(|a| a == "--help" || a == "-h") {
        eprintln!("{USAGE}");
        return 0;
    }
    let opts = match parse_args(args.into_iter()) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("{e}\n\n{USAGE}");
            return 2;
        }
    };
    let Some(dir) = opts.data_dir.or_else(default_data_dir) else {
        eprintln!("Can't tell where Qorvii keeps its data. Pass --data-dir <folder>.");
        return 1;
    };
    if !dir.join(db::FILE_NAME).exists() {
        eprintln!(
            "No Qorvii database in {}. Open the Qorvii app once first, or pass --data-dir.",
            dir.display()
        );
        return 1;
    }
    let db = match Db::open(&dir) {
        Ok(db) => db,
        Err(e) => {
            eprintln!("Can't open the Qorvii database: {e}");
            return 1;
        }
    };
    // Held until this function returns, so a clean exit takes the file away.
    let _presence = presence::Presence::start(&dir, opts.read_only);
    let server = Qorvii {
        db,
        read_only: opts.read_only,
    };
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(r) => r,
        Err(e) => {
            eprintln!("Can't start: {e}");
            return 1;
        }
    };
    let result = runtime.block_on(async {
        let running = server.serve(stdio()).await.map_err(|e| e.to_string())?;
        running
            .waiting()
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    });
    match result {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("qorvii-mcp stopped: {e}");
            1
        }
    }
}

#[derive(Clone)]
struct Qorvii {
    db: Db,
    read_only: bool,
}

type ToolResult = Result<CallToolResult, ErrorData>;

/// JSON text, which is what an AI reads best.
fn json(value: &impl Serialize) -> ToolResult {
    match serde_json::to_string_pretty(value) {
        Ok(text) => Ok(CallToolResult::success(vec![ContentBlock::text(text)])),
        Err(e) => Err(ErrorData::internal_error(e.to_string(), None)),
    }
}

/// A problem the model can act on (bad id, bad input): reported as a tool
/// error, not a protocol error, so the model sees the message and retries.
fn refuse(message: impl Into<String>) -> ToolResult {
    Ok(CallToolResult::error(vec![ContentBlock::text(
        message.into(),
    )]))
}

fn failed(e: AppError) -> ToolResult {
    match e {
        AppError::Db(_) | AppError::Io(_) | AppError::Internal(_) => {
            Err(ErrorData::internal_error(e.to_string(), None))
        }
        other => refuse(other.to_string()),
    }
}

const READ_ONLY: &str = "Qorvii's MCP server is running in read-only mode (--read-only), so it can't add or change anything.";

impl Qorvii {
    fn writable(&self) -> bool {
        !self.read_only
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct ListNotes {
    /// Text to look for in titles and Markdown bodies. Leave out for every note.
    query: Option<String>,
    /// Only "markdown" or only "diagram".
    kind: Option<Kind>,
    /// Only notes in this workspace (an id from list_workspaces).
    workspace_id: Option<i64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct NoteId {
    /// The note's id, from list_notes.
    id: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct CreateNote {
    /// The workspace's id, from list_workspaces. Everything in Qorvii belongs to a workspace.
    workspace_id: i64,
    title: String,
    /// The note's text, in Markdown.
    markdown: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct UpdateNote {
    id: i64,
    /// New title. Leave out to keep it.
    title: Option<String>,
    /// New Markdown text, replacing the whole body. Leave out to keep it.
    markdown: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct AppendNote {
    id: i64,
    /// Markdown to add at the end of the note, after a blank line.
    markdown: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct CreateDiagram {
    /// The workspace's id, from list_workspaces. Everything in Qorvii belongs to a workspace.
    workspace_id: i64,
    title: String,
    /// The boxes. Each has a unique `id` (used by edges), a `label`, and an
    /// optional `shape`: rectangle (default), ellipse or diamond.
    nodes: Vec<diagram::Node>,
    /// Arrows from one node id to another, with an optional `label`.
    #[serde(default)]
    edges: Vec<diagram::Edge>,
    /// "down" (default, top to bottom) or "right" (left to right).
    #[serde(default)]
    direction: diagram::Direction,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct ListTasks {
    /// Only tasks with this status: todo, in_progress or done.
    status: Option<Status>,
    /// Only tasks in this workspace (an id from list_workspaces).
    workspace_id: Option<i64>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct CreateTask {
    title: String,
    /// 1 low, 2 medium (default), 3 high.
    priority: Option<i64>,
    /// The workspace's id, from list_workspaces. Everything in Qorvii belongs to a workspace.
    workspace_id: i64,
    /// Due date, YYYY-MM-DD.
    due: Option<String>,
    /// Due time, HH:MM. Only with a due date.
    due_time: Option<String>,
    notes: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct UpdateTask {
    id: i64,
    title: Option<String>,
    /// todo, in_progress or done.
    status: Option<Status>,
    /// 1 low, 2 medium, 3 high.
    priority: Option<i64>,
    /// New due date, YYYY-MM-DD. Leave out to keep it.
    due: Option<String>,
    notes: Option<String>,
}

#[tool_router]
impl Qorvii {
    #[tool(
        description = "List notes (Markdown notes and diagrams), newest first, without their full text. Filter by text in the title or Markdown, by kind, or by workspace.",
        annotations(read_only_hint = true)
    )]
    async fn list_notes(&self, Parameters(p): Parameters<ListNotes>) -> ToolResult {
        match self
            .db
            .call(move |c| notes::search(c, p.query.as_deref(), p.kind, p.workspace_id, LIST_LIMIT))
            .await
        {
            Ok(list) => json(&list),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Read one note. A Markdown note returns its text. A diagram returns the text of its boxes and arrows (the drawing itself is not returned).",
        annotations(read_only_hint = true)
    )]
    async fn read_note(&self, Parameters(p): Parameters<NoteId>) -> ToolResult {
        match self.db.call(move |c| notes::get(c, p.id)).await {
            Ok(note) => {
                let body = match note.kind {
                    Kind::Markdown => note.body,
                    Kind::Diagram => diagram_text(&note.body),
                };
                json(&serde_json::json!({
                    "id": note.id,
                    "title": note.title,
                    "kind": note.kind,
                    "updated_at": note.updated_at,
                    "body": body,
                }))
            }
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Add a Markdown note to a workspace in Qorvii. Write the text in Markdown; it appears in that workspace's Notes.",
        annotations(read_only_hint = false, destructive_hint = false)
    )]
    async fn create_note(&self, Parameters(p): Parameters<CreateNote>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let input = NewNote {
            title: p.title,
            kind: Kind::Markdown,
            body: Some(p.markdown),
            workspace_id: p.workspace_id,
        };
        match self.db.call(move |c| notes::create(c, input)).await {
            Ok(n) => json(&serde_json::json!({ "id": n.id, "title": n.title, "kind": n.kind })),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Change a Markdown note's title or replace its whole text. To add to the end without losing what is there, use append_to_note instead. Diagrams can't be edited this way.",
        annotations(read_only_hint = false, destructive_hint = true)
    )]
    async fn update_note(&self, Parameters(p): Parameters<UpdateNote>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let result = self
            .db
            .call(move |c| {
                if notes::get(c, p.id)?.kind != Kind::Markdown {
                    return Err(AppError::Invalid(
                        "That note is a diagram; only Markdown notes can be edited here".into(),
                    ));
                }
                notes::update(
                    c,
                    p.id,
                    NotePatch {
                        title: p.title,
                        body: p.markdown,
                        workspace_id: None,
                    },
                )
            })
            .await;
        match result {
            Ok(n) => json(
                &serde_json::json!({ "id": n.id, "title": n.title, "updated_at": n.updated_at }),
            ),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Add Markdown to the end of an existing Markdown note, after a blank line. Keeps everything already there.",
        annotations(read_only_hint = false, destructive_hint = false)
    )]
    async fn append_to_note(&self, Parameters(p): Parameters<AppendNote>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let result = self
            .db
            .call(move |c| {
                let note = notes::get(c, p.id)?;
                if note.kind != Kind::Markdown {
                    return Err(AppError::Invalid(
                        "That note is a diagram; only Markdown notes can be added to".into(),
                    ));
                }
                let body = if note.body.trim().is_empty() {
                    p.markdown
                } else {
                    format!("{}\n\n{}", note.body.trim_end(), p.markdown)
                };
                notes::update(
                    c,
                    p.id,
                    NotePatch {
                        title: None,
                        body: Some(body),
                        workspace_id: None,
                    },
                )
            })
            .await;
        match result {
            Ok(n) => json(
                &serde_json::json!({ "id": n.id, "title": n.title, "updated_at": n.updated_at }),
            ),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Draw a diagram (flowchart, architecture, sequence of steps…) as a new note on Qorvii's whiteboard. Give boxes (nodes) and arrows (edges) by id; do not give coordinates, they are laid out automatically in layers. Works best up to about 30 nodes. The person can move and edit everything afterwards.",
        annotations(read_only_hint = false, destructive_hint = false)
    )]
    async fn create_diagram(&self, Parameters(p): Parameters<CreateDiagram>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let body = match diagram::scene(&p.nodes, &p.edges, p.direction) {
            Ok(b) => b,
            Err(e) => return failed(e),
        };
        let input = NewNote {
            title: p.title,
            kind: Kind::Diagram,
            body: Some(body),
            workspace_id: p.workspace_id,
        };
        match self.db.call(move |c| notes::create(c, input)).await {
            Ok(n) => json(&serde_json::json!({
                "id": n.id,
                "title": n.title,
                "kind": n.kind,
                "nodes": p.nodes.len(),
                "edges": p.edges.len(),
            })),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "List tasks, in progress first, then todo, then done. Optionally only one status or one workspace.",
        annotations(read_only_hint = true)
    )]
    async fn list_tasks(&self, Parameters(p): Parameters<ListTasks>) -> ToolResult {
        match self.db.call(|c| tasks::list(c)).await {
            Ok(list) => {
                let list: Vec<_> = list
                    .into_iter()
                    .filter(|t| p.status.is_none_or(|s| s == t.status))
                    .filter(|t| p.workspace_id.is_none_or(|w| w == t.workspace_id))
                    .collect();
                json(&list)
            }
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Add a task to a workspace. Priority is 1 (low), 2 (medium, default) or 3 (high). Due is a YYYY-MM-DD date.",
        annotations(read_only_hint = false, destructive_hint = false)
    )]
    async fn create_task(&self, Parameters(p): Parameters<CreateTask>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let input = NewTask {
            title: p.title,
            priority: p.priority,
            workspace_id: p.workspace_id,
            due: p.due,
            due_time: p.due_time,
            notes: p.notes,
        };
        match self.db.call(move |c| tasks::create(c, input)).await {
            Ok(t) => json(&t),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "Change a task: its title, status (todo, in_progress, done), priority, due date or notes. Only the fields you give change.",
        annotations(read_only_hint = false, destructive_hint = true)
    )]
    async fn update_task(&self, Parameters(p): Parameters<UpdateTask>) -> ToolResult {
        if !self.writable() {
            return refuse(READ_ONLY);
        }
        let patch = TaskPatch {
            title: p.title,
            status: p.status,
            priority: p.priority,
            due: p.due.map(Some),
            notes: p.notes.map(Some),
            ..Default::default()
        };
        match self.db.call(move |c| tasks::update(c, p.id, patch)).await {
            Ok(t) => json(&t),
            Err(e) => failed(e),
        }
    }

    #[tool(
        description = "List workspaces (id, name). Every note and task belongs to one: call this first to get the workspace_id to create them in.",
        annotations(read_only_hint = true)
    )]
    async fn list_workspaces(&self) -> ToolResult {
        match self.db.call(|c| workspaces::list(c)).await {
            Ok(list) => {
                let list: Vec<_> = list
                    .into_iter()
                    .map(|w| serde_json::json!({ "id": w.id, "name": w.name, "archived": w.archived }))
                    .collect();
                json(&list)
            }
            Err(e) => failed(e),
        }
    }
}

#[tool_handler(
    name = "qorvii",
    instructions = "Qorvii keeps a person's notes, diagrams, tasks and workspaces on their computer. Everything belongs to a workspace (one per company, client or project): call list_workspaces first and pass a workspace_id when you create a note, diagram or task. Notes are Markdown or diagrams. To add a diagram, call create_diagram with nodes and edges: you never write coordinates, Qorvii lays the boxes out. To add text, call create_note with Markdown. Tasks have a status (todo, in_progress, done), a priority (1 low, 2 medium, 3 high) and an optional due date (YYYY-MM-DD). The app shows changes the next time its window is focused."
)]
impl ServerHandler for Qorvii {}

/// The labels in a diagram's scene, so a model can read what a diagram says.
fn diagram_text(body: &str) -> String {
    let Ok(doc) = serde_json::from_str::<serde_json::Value>(body) else {
        return String::new();
    };
    let Some(elements) = doc["elements"].as_array() else {
        return "(empty diagram)".into();
    };
    let live = |e: &&serde_json::Value| e["isDeleted"] != true;
    let labels: Vec<String> = elements
        .iter()
        .filter(live)
        .filter(|e| e["type"] == "text")
        .filter_map(|e| e["text"].as_str())
        .map(|t| t.replace('\n', " "))
        .collect();
    let arrows = elements
        .iter()
        .filter(live)
        .filter(|e| e["type"] == "arrow")
        .count();
    if labels.is_empty() && arrows == 0 {
        return "(empty diagram)".into();
    }
    format!(
        "Text in the diagram: {}. Arrows: {arrows}.",
        labels.join(" | ")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_labels_of_a_diagram() {
        let body = diagram::scene(
            &[
                diagram::Node {
                    id: "a".into(),
                    label: "User".into(),
                    shape: Default::default(),
                },
                diagram::Node {
                    id: "b".into(),
                    label: "API".into(),
                    shape: Default::default(),
                },
            ],
            &[diagram::Edge {
                from: "a".into(),
                to: "b".into(),
                label: Some("login".into()),
            }],
            Default::default(),
        )
        .unwrap();
        let text = diagram_text(&body);
        assert!(text.contains("User") && text.contains("API") && text.contains("login"));
        assert!(text.contains("Arrows: 1"));
        assert_eq!(diagram_text(""), "");
        assert_eq!(diagram_text("{\"elements\":[]}"), "(empty diagram)");
    }

    #[test]
    fn parses_options() {
        let o = parse_args(
            ["--read-only", "--data-dir", "/x"]
                .map(String::from)
                .into_iter(),
        )
        .unwrap();
        assert!(o.read_only);
        assert_eq!(o.data_dir, Some(PathBuf::from("/x")));
        assert!(parse_args(["--nope"].map(String::from).into_iter()).is_err());
        assert!(parse_args(["--data-dir"].map(String::from).into_iter()).is_err());
    }

    #[test]
    fn read_only_refuses_writes() {
        let db = Db::open_in_memory().unwrap();
        let server = Qorvii {
            db,
            read_only: true,
        };
        assert!(!server.writable());
        let server = Qorvii {
            read_only: false,
            ..server
        };
        assert!(server.writable());
    }
}
