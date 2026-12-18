//! Organizer: plan → preview → apply → undo, for roots in `managed` mode only.
//!
//! [`plan`] is pure: it gets the files, the template, the rules and the paths
//! already taken, and returns where each file would go. Nothing touches the
//! disk until [`apply`], and every operation it makes is recorded so [`undo`]
//! can put the batch back.
//!
//! Guarantees: no delete, no overwrite (a taken name gets a number), no move
//! to another disk, and a file that changed since the plan is skipped.

mod apply;
pub mod rules;
pub mod templates;
#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::files::Category;

pub use apply::{ApplyReport, Batch, UndoReport, apply, batches, undo};
pub use rules::{Rule, RuleInput};
pub use templates::{SavedTemplate, TemplateInput};

pub const DEFAULT_TEMPLATE: &str = "{workspace}/{category}/{year}/{name}";
const TEMPLATE_KEY: &str = "organize_template";
const PLACEHOLDERS: [&str; 4] = ["workspace", "category", "year", "name"];

// ------------------------------------------------------------------ template

/// A checked template: `/`-separated parts, each mixing text and placeholders.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Template {
    text: String,
    parts: Vec<String>,
}

impl Template {
    pub fn parse(text: &str) -> AppResult<Template> {
        let text = text.trim().trim_matches('/').replace('\\', "/");
        if text.is_empty() {
            return Err(AppError::Invalid("The template is empty".into()));
        }
        if text.len() > 200 {
            return Err(AppError::Invalid("The template is too long".into()));
        }
        let parts: Vec<String> = text
            .split('/')
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .collect();
        for part in &parts {
            if part == "." || part == ".." {
                return Err(AppError::Invalid(
                    "The template can't use . or .. as a folder".into(),
                ));
            }
            let mut rest = part.as_str();
            while let Some(open) = rest.find('{') {
                let Some(close) = rest[open..].find('}') else {
                    return Err(AppError::Invalid(format!("“{part}” has a {{ without a }}")));
                };
                let key = &rest[open + 1..open + close];
                if !PLACEHOLDERS.contains(&key) {
                    return Err(AppError::Invalid(format!(
                        "{{{key}}} isn't a placeholder. Use {{workspace}}, {{category}}, {{year}} or {{name}}"
                    )));
                }
                rest = &rest[open + close + 1..];
            }
            if rest.contains('}') {
                return Err(AppError::Invalid(format!("“{part}” has a }} without a {{")));
            }
        }
        if !parts.last().is_some_and(|p| p.contains("{name}")) {
            return Err(AppError::Invalid(
                "The template must end with {name}, so files keep their names".into(),
            ));
        }
        if parts[..parts.len() - 1]
            .iter()
            .any(|p| p.contains("{name}"))
        {
            return Err(AppError::Invalid("Use {name} only in the last part".into()));
        }
        Ok(Template {
            text: parts.join("/"),
            parts,
        })
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    /// The folder (relative to the root) and file name for one file.
    fn render(&self, v: &Values) -> (String, String) {
        let mut dirs: Vec<String> = Vec::new();
        let mut name = String::new();
        for (i, part) in self.parts.iter().enumerate() {
            let last = i == self.parts.len() - 1;
            let mut out = String::new();
            let mut rest = part.as_str();
            while let Some(open) = rest.find('{') {
                out.push_str(&clean_segment(&rest[..open]));
                let close = open + rest[open..].find('}').unwrap_or(0);
                match &rest[open + 1..close] {
                    // A linked folder can be nested: keep its slashes.
                    "workspace" => out.push_str(v.workspace),
                    "category" => out.push_str(v.category),
                    "year" => out.push_str(v.year),
                    "name" => out.push_str(v.name),
                    _ => {}
                }
                rest = &rest[close + 1..];
            }
            out.push_str(&clean_segment(rest));
            if last {
                name = out;
            } else {
                dirs.extend(
                    out.split('/')
                        .map(str::trim)
                        .filter(|s| !s.is_empty() && *s != "." && *s != "..")
                        .map(String::from),
                );
            }
        }
        (dirs.join("/"), name)
    }
}

struct Values<'a> {
    workspace: &'a str,
    category: &'a str,
    year: &'a str,
    name: &'a str,
}

/// Removes characters no file system takes in a name.
fn clean_segment(s: &str) -> String {
    s.chars()
        .filter(|c| {
            !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && !c.is_control()
        })
        .collect::<String>()
}

/// `{name}`: the file name with runs of spaces turned into one `-`. A copy
/// number like ` (2)` keeps its space.
pub fn tidy_name(name: &str) -> String {
    let cleaned = clean_segment(name);
    let cleaned = cleaned.trim();
    let (stem, ext) = match cleaned.rfind('.') {
        Some(i) if i > 0 => (&cleaned[..i], &cleaned[i..]),
        _ => (cleaned, ""),
    };
    let bare = strip_number(stem);
    let suffix = &stem[bare.len()..];
    let mut out = String::with_capacity(cleaned.len());
    let mut space = false;
    for c in bare.trim().chars() {
        if c.is_whitespace() {
            space = true;
        } else {
            if space && !out.is_empty() {
                out.push('-');
            }
            space = false;
            out.push(c);
        }
    }
    if out.is_empty() {
        return name.to_string();
    }
    out.push_str(suffix);
    out.push_str(ext.trim());
    out
}

pub fn category_label(c: Category) -> &'static str {
    match c {
        Category::Contracts => "Contracts",
        Category::Finance => "Finance",
        Category::Documents => "Documents",
        Category::Images => "Images",
        Category::Code => "Code",
        Category::Archives => "Archives",
        Category::Media => "Media",
        Category::Other => "Other",
    }
}

/// The UTC year of a time in milliseconds since 1970.
pub fn year_of(ms: i64) -> i64 {
    // Howard Hinnant's civil-from-days.
    let days = ms.div_euclid(86_400_000);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    yoe + era * 400 + i64::from(month <= 2)
}

/// `report.pdf` → `report (2).pdf`; `notes (1).txt` → `notes (2).txt`.
pub fn numbered(name: &str, n: u32) -> String {
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    let stem = strip_number(stem);
    format!("{stem} ({n}){ext}")
}

fn strip_number(stem: &str) -> &str {
    if let Some(open) = stem.rfind(" (")
        && stem.ends_with(')')
        && stem[open + 2..stem.len() - 1]
            .chars()
            .all(|c| c.is_ascii_digit())
        && stem.len() > open + 3
    {
        return &stem[..open];
    }
    stem
}

pub fn join(dir: &str, name: &str) -> String {
    if dir.is_empty() {
        name.to_string()
    } else {
        format!("{dir}/{name}")
    }
}

/// Paths compare without case: macOS and Windows disks ignore it.
pub fn path_key(rel: &str) -> String {
    rel.to_lowercase()
}

// ---------------------------------------------------------------------- plan

/// What the planner needs to know about a file.
#[derive(Debug, Clone)]
pub struct PlanFile {
    pub id: i64,
    pub root_id: i64,
    pub rel_path: String,
    pub name: String,
    pub category: Category,
    pub mtime: Option<i64>,
    pub size: i64,
    pub quick_hash: Option<String>,
    pub workspace_id: Option<i64>,
}

/// A workspace as the planner sees it.
#[derive(Debug, Clone)]
pub struct PlanWorkspace {
    pub name: String,
    /// Its own template, used instead of the general one.
    pub template: Option<Template>,
    /// Linked folders, by root: `{workspace}` becomes the shortest one in the
    /// file's root, or else the workspace name.
    pub folders: HashMap<i64, String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Change {
    Move,
    Rename,
    MoveRename,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanItem {
    pub file_id: i64,
    pub root_id: i64,
    pub from: String,
    pub to: String,
    pub change: Change,
    /// The name was taken, so a number was added.
    pub numbered: bool,
    pub workspace_id: i64,
    /// A rule chose the workspace; Apply labels the file with it.
    pub by_rule: bool,
    pub mtime: Option<i64>,
    pub size: i64,
    pub quick_hash: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Plan {
    pub template: String,
    pub items: Vec<PlanItem>,
    pub moves: usize,
    pub renames: usize,
    pub conflicts: usize,
    /// Files left where they are because nothing gives them a workspace.
    pub unassigned: usize,
    /// Files already where the template puts them.
    pub in_place: usize,
}

/// Where each file goes. Pure: `taken` holds the paths in use per root
/// (lowercase, as [`path_key`] makes them), files included.
pub fn plan(
    files: &[PlanFile],
    template: &Template,
    workspaces: &HashMap<i64, PlanWorkspace>,
    rules: &[Rule],
    taken: &HashMap<i64, HashSet<String>>,
) -> Plan {
    let mut out = Plan {
        template: template.text().to_string(),
        ..Plan::default()
    };
    let mut sorted: Vec<&PlanFile> = files.iter().collect();
    sorted.sort_by(|a, b| (a.root_id, &a.rel_path).cmp(&(b.root_id, &b.rel_path)));
    // Targets chosen so far in this plan, per root.
    let mut claimed: HashMap<i64, HashSet<String>> = HashMap::new();
    let empty = HashSet::new();

    for f in sorted {
        let rule = rules::matching(rules, f);
        let (ws_id, by_rule) = match (f.workspace_id, rule.and_then(|r| r.workspace_id)) {
            (Some(id), _) => (id, false),
            (None, Some(id)) => (id, true),
            (None, None) => {
                out.unassigned += 1;
                continue;
            }
        };
        let Some(ws) = workspaces.get(&ws_id) else {
            out.unassigned += 1;
            continue;
        };
        let category = rule.and_then(|r| r.category).unwrap_or(f.category);
        let year = f
            .mtime
            .map_or_else(|| "Undated".to_string(), |m| year_of(m).to_string());
        let ws_folder = ws
            .folders
            .get(&f.root_id)
            .cloned()
            .unwrap_or_else(|| clean_segment(&ws.name).trim().to_string());
        let name = tidy_name(&f.name);
        // Rule template, then workspace template, then the general one.
        let tpl = rule
            .and_then(|r| r.template.as_ref())
            .or(ws.template.as_ref())
            .unwrap_or(template);
        let (dir, new_name) = tpl.render(&Values {
            workspace: &ws_folder,
            category: category_label(category),
            year: &year,
            name: &name,
        });
        let mut to = join(&dir, &new_name);
        if to == f.rel_path {
            out.in_place += 1;
            continue;
        }

        let own = path_key(&f.rel_path);
        let taken_here = taken.get(&f.root_id).unwrap_or(&empty);
        let claimed_here = claimed.entry(f.root_id).or_default();
        let busy = |p: &str| {
            let k = path_key(p);
            k != own && (taken_here.contains(&k) || claimed_here.contains(&k))
        };
        let mut was_numbered = false;
        if busy(&to) {
            was_numbered = true;
            let mut n = 2;
            loop {
                to = join(&dir, &numbered(&new_name, n));
                if !busy(&to) {
                    break;
                }
                n += 1;
            }
            // Numbering may bring it back to where it already is.
            if to == f.rel_path {
                out.in_place += 1;
                continue;
            }
        }
        claimed_here.insert(path_key(&to));

        let (from_dir, from_name) = split(&f.rel_path);
        let (to_dir, to_name) = split(&to);
        let change = match (from_dir == to_dir, from_name == to_name) {
            (true, _) => Change::Rename,
            (false, true) => Change::Move,
            (false, false) => Change::MoveRename,
        };
        if was_numbered {
            out.conflicts += 1;
        } else if change == Change::Move {
            out.moves += 1;
        } else {
            out.renames += 1;
        }
        out.items.push(PlanItem {
            file_id: f.id,
            root_id: f.root_id,
            from: f.rel_path.clone(),
            to,
            change,
            numbered: was_numbered,
            workspace_id: ws_id,
            by_rule,
            mtime: f.mtime,
            size: f.size,
            quick_hash: f.quick_hash.clone(),
        });
    }
    out
}

pub fn split(rel: &str) -> (&str, &str) {
    match rel.rfind('/') {
        Some(i) => (&rel[..i], &rel[i + 1..]),
        None => ("", rel),
    }
}

// --------------------------------------------------------------- loading

/// What to organize: one folder, one workspace, or both.
#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct Scope {
    pub root_id: Option<i64>,
    pub workspace_id: Option<i64>,
}

pub fn saved_template(conn: &Connection) -> AppResult<String> {
    Ok(conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [TEMPLATE_KEY],
            |r| r.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_else(|| DEFAULT_TEMPLATE.to_string()))
}

pub fn save_template(conn: &Connection, t: &Template) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![TEMPLATE_KEY, t.text()],
    )?;
    Ok(())
}

/// Reads what the plan needs from the database and makes the plan. Only
/// files in managed, reachable roots, outside script folders, take part.
pub fn plan_for(conn: &Connection, scope: Scope, template: Option<&str>) -> AppResult<Plan> {
    let template = match template {
        Some(t) => Template::parse(t)?,
        None => Template::parse(&saved_template(conn)?)?,
    };
    if let Some(root) = scope.root_id {
        let mode: Option<String> = conn
            .query_row("SELECT mode FROM roots WHERE id = ?1", [root], |r| r.get(0))
            .optional()?;
        match mode.as_deref() {
            None => return Err(AppError::NotFound(format!("Folder {root} not found"))),
            Some("managed") => {}
            Some(_) => {
                return Err(AppError::Invalid(
                    "Organize works in managed folders only. Switch this folder to Managed first."
                        .into(),
                ));
            }
        }
    }

    let rules = rules::list(conn)?;
    let workspaces = load_workspaces(conn)?;

    // Every path in the managed roots is taken, missing rows too: their
    // paths may come back, and the database keeps paths unique.
    let mut taken: HashMap<i64, HashSet<String>> = HashMap::new();
    let mut files = Vec::new();
    let mut stmt = conn.prepare(
        "SELECT f.id, f.root_id, f.rel_path, f.name, f.category, f.mtime, f.size, f.quick_hash,
                f.workspace_id, f.missing_since IS NOT NULL,
                EXISTS (SELECT 1 FROM script_folders s WHERE s.root_id = f.root_id
                         AND (s.rel_dir = '' OR substr(f.rel_path, 1, length(s.rel_dir) + 1) = s.rel_dir || '/'))
           FROM files f JOIN roots r ON r.id = f.root_id
          WHERE r.mode = 'managed' AND r.online = 1 AND (?1 IS NULL OR f.root_id = ?1)",
    )?;
    let mut rows = stmt.query(params![scope.root_id])?;
    while let Some(r) = rows.next()? {
        let root_id: i64 = r.get(1)?;
        let rel_path: String = r.get(2)?;
        taken
            .entry(root_id)
            .or_default()
            .insert(path_key(&rel_path));
        let missing: bool = r.get(9)?;
        let in_scripts: bool = r.get(10)?;
        if missing || in_scripts {
            continue;
        }
        let category: String = r.get(4)?;
        files.push(PlanFile {
            id: r.get(0)?,
            root_id,
            rel_path,
            name: r.get(3)?,
            category: Category::parse(&category).unwrap_or(Category::Other),
            mtime: r.get(5)?,
            size: r.get(6)?,
            quick_hash: r.get(7)?,
            workspace_id: r.get(8)?,
        });
    }

    let mut p = plan(&files, &template, &workspaces, &rules, &taken);
    if let Some(ws) = scope.workspace_id {
        p.items.retain(|i| i.workspace_id == ws);
        recount(&mut p);
    }
    Ok(p)
}

fn recount(p: &mut Plan) {
    p.moves = 0;
    p.renames = 0;
    p.conflicts = 0;
    for i in &p.items {
        if i.numbered {
            p.conflicts += 1;
        } else if i.change == Change::Move {
            p.moves += 1;
        } else {
            p.renames += 1;
        }
    }
}

fn load_workspaces(conn: &Connection) -> AppResult<HashMap<i64, PlanWorkspace>> {
    let mut out = HashMap::new();
    let mut stmt = conn.prepare(
        "SELECT w.id, w.name, COALESCE(t.pattern, w.organize_template)
           FROM workspaces w LEFT JOIN templates t ON t.id = w.template_id",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(r) = rows.next()? {
        let id: i64 = r.get(0)?;
        let template: Option<String> = r.get(2)?;
        out.insert(
            id,
            PlanWorkspace {
                name: r.get(1)?,
                template: template
                    .filter(|t| !t.trim().is_empty())
                    .and_then(|t| Template::parse(&t).ok()),
                folders: HashMap::new(),
            },
        );
    }
    let mut stmt = conn.prepare(
        "SELECT workspace_id, root_id, rel_dir FROM workspace_folders ORDER BY length(rel_dir) DESC",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(r) = rows.next()? {
        let ws: i64 = r.get(0)?;
        if let Some(w) = out.get_mut(&ws) {
            // Shortest last, so it wins. A linked root gives "": files
            // stay under the root itself.
            w.folders.insert(r.get(1)?, r.get(2)?);
        }
    }
    Ok(out)
}
