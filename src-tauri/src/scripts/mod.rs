//! Scripts: files in added folders, registered from the index, plus
//! one-line commands saved in the app.
//!
//! - Every indexed `.py`, `.js`, `.sh` and `.ps1` file is a script (ignored
//!   paths such as `node_modules` are never indexed). Script folders only
//!   keep Organize from moving the files in them. Files with the same name in one folder (`deploy.sh` and
//!   `deploy.ps1`) are one script with two files; the runner picks the one
//!   for this computer.
//! - The header (see [`header`]) gives the name, workspace, params, secrets,
//!   confirm and platforms. It's read again when the file's mtime changes.
//! - Params go to the script as upper-case environment variables. Nothing is
//!   ever substituted into the script's text.
//!
//! Runtimes: Python and Node for scripts shared by macOS and Windows; `.sh`
//! through `zsh -l` on macOS and Git Bash or WSL on Windows; PowerShell 7
//! (`pwsh`), or Windows PowerShell 5.1 on Windows.

pub mod header;
pub mod runner;
pub mod secrets;

#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::files::assign::clean_rel_dir;
use crate::indexer::roots::{self, display_path};
use crate::indexer::scan::{abs_path, rel_path_of};
use header::{Header, Param, Platform};

pub const NAME_MAX: usize = 80;
pub const COMMAND_MAX: usize = 4000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Runtime {
    Python,
    Node,
    Shell,
    Powershell,
    Command,
}

impl Runtime {
    pub fn as_str(self) -> &'static str {
        match self {
            Runtime::Python => "python",
            Runtime::Node => "node",
            Runtime::Shell => "shell",
            Runtime::Powershell => "powershell",
            Runtime::Command => "command",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        [
            Runtime::Python,
            Runtime::Node,
            Runtime::Shell,
            Runtime::Powershell,
            Runtime::Command,
        ]
        .into_iter()
        .find(|r| r.as_str() == s)
    }

    pub fn of_ext(ext: &str) -> Option<Self> {
        match ext.to_ascii_lowercase().as_str() {
            "py" => Some(Runtime::Python),
            "js" => Some(Runtime::Node),
            "sh" => Some(Runtime::Shell),
            "ps1" => Some(Runtime::Powershell),
            _ => None,
        }
    }

    /// Where it runs when the header doesn't say.
    pub fn default_platforms(self) -> Vec<Platform> {
        // `.sh` runs on Windows too, with Git Bash or WSL.
        vec![Platform::Mac, Platform::Windows]
    }

    /// Which file of a script to prefer on this platform: lower is better.
    fn preference(self, on: Platform) -> u8 {
        match (on, self) {
            (Platform::Mac, Runtime::Shell) => 0,
            (Platform::Windows, Runtime::Powershell) => 0,
            (_, Runtime::Python) => 1,
            (_, Runtime::Node) => 2,
            (Platform::Mac, Runtime::Powershell) => 3,
            // Git Bash or WSL may be missing, so a native file goes first.
            (Platform::Windows, Runtime::Shell) => 3,
            _ => 9,
        }
    }
}

pub const SCRIPT_EXTS: &[&str] = &["py", "js", "sh", "ps1"];

/// One file of a file script.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Variant {
    pub file_id: i64,
    pub runtime: Runtime,
    pub path: String,
    pub location: String,
    pub platforms: Vec<Platform>,
    pub missing: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RunSummary {
    pub id: i64,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub exit_code: Option<i64>,
    pub status: String,
    pub duration_ms: Option<i64>,
    pub runtime: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Script {
    pub id: i64,
    pub name: String,
    /// The runtime of the file that runs here, or `command`.
    pub runtime: Runtime,
    pub workspace_id: Option<i64>,
    /// What the header said for @workspace, when no workspace matched it.
    pub workspace_hint: Option<String>,
    pub confirm: bool,
    pub platforms: Vec<Platform>,
    pub params: Vec<Param>,
    pub secrets: Vec<String>,
    /// Files, best for this computer first. Empty for a command.
    pub variants: Vec<Variant>,
    pub command: Option<String>,
    /// Whether it can run on this computer, and why not.
    pub available: bool,
    pub unavailable_reason: Option<String>,
    pub problems: Vec<String>,
    pub last_run: Option<RunSummary>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ScriptFolder {
    pub id: i64,
    pub root_id: i64,
    pub rel_dir: String,
    pub path: String,
    pub display_path: String,
    pub script_count: i64,
}

/// A command saved in the app. `params` and `secrets` work as in a header.
#[derive(Debug, Clone, Deserialize)]
pub struct CommandInput {
    pub name: String,
    pub command: String,
    /// Every saved command belongs to a workspace.
    pub workspace_id: i64,
    #[serde(default)]
    pub params: Vec<Param>,
    #[serde(default)]
    pub secrets: Vec<String>,
    #[serde(default)]
    pub confirm: bool,
    #[serde(default)]
    pub platforms: Option<Vec<Platform>>,
}

// ---------------------------------------------------------------- reading

struct Row {
    id: i64,
    name: String,
    runtime: String,
    command: Option<String>,
    platforms_json: String,
    params_json: String,
    secrets_json: String,
    workspace_id: Option<i64>,
    confirm: bool,
}

fn json<T: for<'de> Deserialize<'de> + Default>(s: &str) -> T {
    serde_json::from_str(s).unwrap_or_default()
}

fn to_json<T: Serialize>(v: &T) -> String {
    serde_json::to_string(v).unwrap_or_else(|_| "null".into())
}

fn load_rows(conn: &Connection, only: Option<i64>) -> AppResult<Vec<Row>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, runtime, command, platforms_json, params_json, secrets_json,
                workspace_id, confirm
           FROM scripts WHERE ?1 IS NULL OR id = ?1
          ORDER BY name COLLATE NOCASE, id",
    )?;
    let rows = stmt.query_map([only], |r| {
        Ok(Row {
            id: r.get(0)?,
            name: r.get(1)?,
            runtime: r.get(2)?,
            command: r.get(3)?,
            platforms_json: r.get(4)?,
            params_json: r.get(5)?,
            secrets_json: r.get(6)?,
            workspace_id: r.get(7)?,
            confirm: r.get::<_, i64>(8)? != 0,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn variants_of(conn: &Connection, script_id: i64) -> AppResult<Vec<(Variant, Header)>> {
    let mut stmt = conn.prepare_cached(
        "SELECT sf.file_id, sf.runtime, sf.header_json, r.path, f.rel_path,
                f.missing_since IS NOT NULL OR r.online = 0
           FROM script_files sf
           JOIN files f ON f.id = sf.file_id
           JOIN roots r ON r.id = f.root_id
          WHERE sf.script_id = ?1",
    )?;
    let rows = stmt.query_map([script_id], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, bool>(5)?,
        ))
    })?;
    let on = Platform::current();
    let mut out = Vec::new();
    for row in rows {
        let (file_id, runtime, header_json, root, rel, missing) = row?;
        let Some(runtime) = Runtime::parse(&runtime) else {
            continue;
        };
        let header: Header = json(&header_json);
        let abs = abs_path(Path::new(&root), &rel);
        let parent = abs.parent().unwrap_or(Path::new(&root));
        out.push((
            Variant {
                file_id,
                runtime,
                path: abs.to_string_lossy().into_owned(),
                location: display_path(&parent.to_string_lossy()),
                platforms: header
                    .platforms
                    .clone()
                    .unwrap_or_else(|| runtime.default_platforms()),
                missing,
            },
            header,
        ));
    }
    out.sort_by_key(|(v, _)| {
        (
            v.missing,
            !v.platforms.contains(&on),
            v.runtime.preference(on),
            v.file_id,
        )
    });
    Ok(out)
}

fn last_run(conn: &Connection, script_id: i64) -> AppResult<Option<RunSummary>> {
    Ok(runs(conn, script_id, 1)?.into_iter().next())
}

pub fn runs(conn: &Connection, script_id: i64, limit: i64) -> AppResult<Vec<RunSummary>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, started_at, ended_at, exit_code, status, duration_ms, runtime, message
           FROM script_runs WHERE script_id = ?1 ORDER BY id DESC LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![script_id, limit], |r| {
        Ok(RunSummary {
            id: r.get(0)?,
            started_at: r.get(1)?,
            ended_at: r.get(2)?,
            exit_code: r.get(3)?,
            status: r.get(4)?,
            duration_ms: r.get(5)?,
            runtime: r.get(6)?,
            message: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn build(conn: &Connection, row: Row) -> AppResult<Script> {
    let on = Platform::current();
    let stored_platforms: Vec<Platform> = json(&row.platforms_json);
    let params: Vec<Param> = json(&row.params_json);
    let secrets: Vec<String> = json(&row.secrets_json);
    let last_run = last_run(conn, row.id)?;
    if row.command.is_some() {
        let platforms = if stored_platforms.is_empty() {
            Runtime::Command.default_platforms()
        } else {
            stored_platforms
        };
        let available = platforms.contains(&on);
        return Ok(Script {
            id: row.id,
            name: row.name,
            runtime: Runtime::Command,
            workspace_id: row.workspace_id,
            workspace_hint: None,
            confirm: row.confirm,
            unavailable_reason: (!available).then(|| unavailable_text(&platforms)),
            available,
            platforms,
            params,
            secrets,
            variants: Vec::new(),
            command: row.command,
            problems: Vec::new(),
            last_run,
        });
    }

    let variants = variants_of(conn, row.id)?;
    let mut platforms: Vec<Platform> = Vec::new();
    let mut problems = Vec::new();
    let mut hint = None;
    for (v, h) in &variants {
        for p in &v.platforms {
            if !platforms.contains(p) {
                platforms.push(*p);
            }
        }
        let file = v.path.rsplit(['/', '\\']).next().unwrap_or_default();
        problems.extend(h.problems.iter().map(|p| format!("{file}: {p}")));
        if hint.is_none() {
            hint.clone_from(&h.workspace);
        }
    }
    platforms.sort_by_key(|p| *p as u8);
    let best = variants.first().map(|(v, _)| v);
    let runnable = best.filter(|v| !v.missing && v.platforms.contains(&on));
    let unavailable_reason = match (best, runnable) {
        (_, Some(_)) => None,
        (None, _) => Some("Its file is gone".to_string()),
        (Some(v), None) if v.missing => Some("Its file can't be found right now".to_string()),
        (Some(_), None) => Some(unavailable_text(&platforms)),
    };
    let workspace_hint = hint.filter(|_| row.workspace_id.is_none());
    Ok(Script {
        id: row.id,
        name: row.name,
        runtime: best
            .map(|v| v.runtime)
            .or_else(|| Runtime::parse(&row.runtime))
            .unwrap_or(Runtime::Python),
        workspace_id: row.workspace_id,
        workspace_hint,
        confirm: row.confirm,
        available: unavailable_reason.is_none(),
        unavailable_reason,
        platforms,
        params,
        secrets,
        variants: variants.into_iter().map(|(v, _)| v).collect(),
        command: None,
        problems,
        last_run,
    })
}

fn unavailable_text(platforms: &[Platform]) -> String {
    match (Platform::current(), platforms) {
        (Platform::Windows, [Platform::Mac]) => "Mac only: not available on Windows".into(),
        (Platform::Mac, [Platform::Windows]) => "Windows only: not available on this Mac".into(),
        _ => "Not available on this computer".into(),
    }
}

/// A script file the person chose to ignore, for the list that brings it back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct IgnoredScript {
    pub root_id: i64,
    pub rel_path: String,
    pub name: String,
    /// Where the file is, home shown as `~`.
    pub location: String,
}

/// Stops offering a script: its files stay indexed, but are no longer scripts.
/// A saved command has no file to ignore; delete it instead.
pub fn ignore(conn: &mut Connection, script_id: i64) -> AppResult<()> {
    let script = get(conn, script_id)?;
    let ws = script
        .workspace_id
        .ok_or_else(|| AppError::Invalid("This script has no workspace".into()))?;
    if script.command.is_some() {
        return Err(AppError::Invalid(
            "A saved command can't be ignored. Delete it instead.".into(),
        ));
    }
    {
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT OR REPLACE INTO script_ignored (root_id, rel_path, name, workspace_id)
             SELECT f.root_id, f.rel_path, ?2, ?3
               FROM script_files sf JOIN files f ON f.id = sf.file_id
              WHERE sf.script_id = ?1",
            params![script_id, script.name, ws],
        )?;
        tx.commit()?;
    }
    sync(conn)?;
    Ok(())
}

/// The ignored scripts of a workspace, by name.
pub fn ignored(conn: &Connection, workspace_id: i64) -> AppResult<Vec<IgnoredScript>> {
    let mut stmt = conn.prepare(
        "SELECT i.root_id, i.rel_path, i.name, r.path
           FROM script_ignored i JOIN roots r ON r.id = i.root_id
          WHERE i.workspace_id = ?1
          ORDER BY i.name COLLATE NOCASE, i.rel_path",
    )?;
    let rows = stmt.query_map([workspace_id], |r| {
        let root: String = r.get(3)?;
        let rel: String = r.get(1)?;
        let abs = abs_path(Path::new(&root), &rel);
        let parent = abs.parent().unwrap_or(Path::new(&root));
        Ok(IgnoredScript {
            root_id: r.get(0)?,
            rel_path: rel,
            name: r.get(2)?,
            location: display_path(&parent.to_string_lossy()),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Offers an ignored script again.
pub fn unignore(conn: &mut Connection, root_id: i64, rel_path: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM script_ignored WHERE root_id = ?1 AND rel_path = ?2",
        params![root_id, rel_path],
    )?;
    sync(conn)?;
    Ok(())
}

/// The most of a script file that is sent to the window.
pub const SOURCE_MAX: usize = 256 * 1024;

/// What the window shows of a script file: its text, cut at [`SOURCE_MAX`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Source {
    pub text: String,
    /// The file is longer than what is shown.
    pub truncated: bool,
}

/// Where a script's file is on disk. Only files that belong to a script resolve,
/// so neither reading nor saving can reach anything else.
fn script_file_path(conn: &Connection, file_id: i64) -> AppResult<PathBuf> {
    let (root, rel): (String, String) = conn
        .query_row(
            "SELECT r.path, f.rel_path
               FROM script_files sf
               JOIN files f ON f.id = sf.file_id
               JOIN roots r ON r.id = f.root_id
              WHERE sf.file_id = ?1",
            [file_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Script file {file_id} not found")))?;
    Ok(abs_path(Path::new(&root), &rel))
}

/// The text of one file of a script.
pub fn source(conn: &Connection, file_id: i64) -> AppResult<Source> {
    use std::io::Read;
    let path = script_file_path(conn, file_id)?;
    let file = std::fs::File::open(&path)
        .map_err(|_| AppError::NotFound(format!("{} can't be read right now", path.display())))?;
    let mut bytes = Vec::new();
    file.take(SOURCE_MAX as u64 + 1).read_to_end(&mut bytes)?;
    let truncated = bytes.len() > SOURCE_MAX;
    bytes.truncate(SOURCE_MAX);
    Ok(Source {
        text: String::from_utf8_lossy(&bytes).into_owned(),
        truncated,
    })
}

/// Saves new text into a script's file, in place, so its permissions stay.
/// The file must already exist: this edits a script, it doesn't make one.
pub fn save_source(conn: &Connection, file_id: i64, text: &str) -> AppResult<()> {
    let path = script_file_path(conn, file_id)?;
    if !path.is_file() {
        return Err(AppError::NotFound(format!(
            "{} can't be found right now",
            path.display()
        )));
    }
    std::fs::write(&path, text)?;
    Ok(())
}

/// Every script, or a workspace's only, by name.
pub fn list(conn: &Connection, workspace_id: Option<i64>) -> AppResult<Vec<Script>> {
    load_rows(conn, None)?
        .into_iter()
        .filter(|r| workspace_id.is_none() || r.workspace_id == workspace_id)
        .map(|r| build(conn, r))
        .collect()
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Script> {
    let row = load_rows(conn, Some(id))?
        .into_iter()
        .next()
        .ok_or_else(|| AppError::NotFound(format!("Script {id} not found")))?;
    build(conn, row)
}

// ------------------------------------------------------------ script folders

pub fn folders(conn: &Connection) -> AppResult<Vec<ScriptFolder>> {
    let mut stmt = conn.prepare(
        "SELECT sf.id, sf.root_id, sf.rel_dir, r.path,
                (SELECT count(DISTINCT x.script_id) FROM script_files x
                   JOIN files f ON f.id = x.file_id
                  WHERE f.root_id = sf.root_id
                    AND (sf.rel_dir = '' OR substr(f.rel_path, 1, length(sf.rel_dir) + 1) = sf.rel_dir || '/'))
           FROM script_folders sf JOIN roots r ON r.id = sf.root_id
          ORDER BY r.path COLLATE NOCASE, sf.rel_dir COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        let root: String = r.get(3)?;
        let rel_dir: String = r.get(2)?;
        let path = abs_path(Path::new(&root), &rel_dir)
            .to_string_lossy()
            .into_owned();
        Ok(ScriptFolder {
            id: r.get(0)?,
            root_id: r.get(1)?,
            display_path: display_path(&path),
            path,
            rel_dir,
            script_count: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Makes a folder picked on disk a script folder. A folder inside an added
/// folder is used there; any other is added as a new folder first, linked to
/// `workspace_id` (every folder belongs to a workspace). Returns the id of a
/// root it added, so the caller can scan it.
pub fn add_folder(
    conn: &mut Connection,
    path: &str,
    workspace_id: i64,
) -> AppResult<(ScriptFolder, Option<i64>)> {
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
            let (link, added) =
                crate::files::assign::link_path(conn, workspace_id, &path.to_string_lossy())?;
            (link.root_id, String::new(), added)
        }
    };
    let rel_dir = clean_rel_dir(&rel_dir)?;
    conn.execute(
        "INSERT OR IGNORE INTO script_folders (root_id, rel_dir) VALUES (?1, ?2)",
        params![root_id, rel_dir],
    )?;
    sync(conn)?;
    let folder = folders(conn)?
        .into_iter()
        .find(|f| f.root_id == root_id && f.rel_dir == rel_dir)
        .ok_or_else(|| AppError::Internal("The script folder wasn't saved".into()))?;
    Ok((folder, added))
}

/// Stops protecting a folder as a script folder. Its scripts stay.
pub fn remove_folder(conn: &mut Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM script_folders WHERE id = ?1", [id])? == 0 {
        return Err(AppError::NotFound(format!("Script folder {id} not found")));
    }
    sync(conn)?;
    Ok(())
}

// ---------------------------------------------------------------- registry

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct SyncStats {
    pub scripts: usize,
    pub added: usize,
    pub removed: usize,
    pub headers_read: usize,
}

struct Candidate {
    file_id: i64,
    root_id: i64,
    root_path: String,
    rel_path: String,
    mtime: Option<i64>,
    runtime: Runtime,
    file_ws: Option<i64>,
}

/// "deploy_staging" → "Deploy staging".
pub fn humanize(stem: &str) -> String {
    let words: Vec<&str> = stem
        .split(['_', '-', ' ', '.'])
        .filter(|w| !w.is_empty())
        .collect();
    let s = words.join(" ");
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().chain(c).collect(),
        None => stem.to_string(),
    }
}

fn slug(s: &str) -> String {
    s.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_lowercase)
        .collect::<Vec<_>>()
        .join("-")
}

/// A workspace for a header's `@workspace`: by its name or first word,
/// ignoring case and punctuation (`company-x` is “Company X”).
fn resolve_workspace(workspaces: &[(i64, String)], value: &str) -> Option<i64> {
    let want = slug(value);
    if want.is_empty() {
        return None;
    }
    workspaces
        .iter()
        .find(|(_, n)| slug(n) == want)
        .or_else(|| {
            workspaces
                .iter()
                .find(|(_, n)| slug(n).split('-').next() == Some(want.as_str()))
        })
        .map(|(id, _)| *id)
}

/// Brings the scripts table in line with the script files in added folders.
/// Reads a header from disk only for files that are new or changed.
pub fn sync(conn: &mut Connection) -> AppResult<SyncStats> {
    let mut stats = SyncStats::default();
    let tx = conn.transaction()?;

    // 1. Script files in every added folder.
    let mut candidates: Vec<Candidate> = Vec::new();
    {
        let marks = SCRIPT_EXTS
            .iter()
            .map(|e| format!("'{e}'"))
            .collect::<Vec<_>>()
            .join(",");
        let mut stmt = tx.prepare(&format!(
            "SELECT f.id, f.root_id, r.path, f.rel_path, f.mtime, f.ext, f.workspace_id
               FROM files f
               JOIN roots r ON r.id = f.root_id
              WHERE f.missing_since IS NULL AND lower(f.ext) IN ({marks})
                AND NOT EXISTS (SELECT 1 FROM script_ignored i
                                 WHERE i.root_id = f.root_id AND i.rel_path = f.rel_path)
              ORDER BY f.id"
        ))?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<i64>>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, Option<i64>>(6)?,
            ))
        })?;
        for row in rows {
            let (file_id, root_id, root_path, rel_path, mtime, ext, file_ws) = row?;
            if let Some(runtime) = Runtime::of_ext(&ext) {
                candidates.push(Candidate {
                    file_id,
                    root_id,
                    root_path,
                    rel_path,
                    mtime,
                    runtime,
                    file_ws,
                });
            }
        }
    }

    // 2. Headers: kept when the mtime is the same, read again otherwise.
    let known: HashMap<i64, (i64, Option<i64>, String)> = tx
        .prepare("SELECT file_id, script_id, mtime, header_json FROM script_files")?
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                (r.get(1)?, r.get(2)?, r.get::<_, String>(3)?),
            ))
        })?
        .collect::<Result<_, _>>()?;
    let mut headers: HashMap<i64, Header> = HashMap::new();
    for c in &candidates {
        let header = match known.get(&c.file_id) {
            Some((_, mtime, h)) if *mtime == c.mtime => json(h),
            _ => {
                stats.headers_read += 1;
                header::read(&abs_path(Path::new(&c.root_path), &c.rel_path)).unwrap_or_default()
            }
        };
        headers.insert(c.file_id, header);
    }

    // 3. Group by folder and name without the extension.
    let mut groups: HashMap<(i64, String), Vec<&Candidate>> = HashMap::new();
    for c in &candidates {
        let stem = match c.rel_path.rsplit_once('.') {
            Some((s, _)) => s.to_lowercase(),
            None => c.rel_path.to_lowercase(),
        };
        groups.entry((c.root_id, stem)).or_default().push(c);
    }
    let workspaces: Vec<(i64, String)> = tx
        .prepare("SELECT id, name FROM workspaces")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;

    let on = Platform::current();
    let mut keep_files: HashSet<i64> = HashSet::new();
    let mut keep_scripts: HashSet<i64> = HashSet::new();
    let mut group_list: Vec<_> = groups.into_iter().collect();
    group_list.sort_by(|a, b| a.0.cmp(&b.0));
    for (_, mut files) in group_list {
        files.sort_by_key(|c| (c.runtime.preference(on), c.file_id));
        // An existing script keeps its id (and run history): the lowest one
        // any of these files belonged to.
        let existing: Vec<i64> = files
            .iter()
            .filter_map(|c| known.get(&c.file_id).map(|k| k.0))
            .collect();
        let merged = |id: &i64| keep_scripts.contains(id);
        let script_id = existing.iter().copied().filter(|id| !merged(id)).min();

        let first = files[0];
        let hs: Vec<&Header> = files.iter().map(|c| &headers[&c.file_id]).collect();
        let stem_name = {
            let name = first.rel_path.rsplit('/').next().unwrap_or(&first.rel_path);
            humanize(name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name))
        };
        let name = hs.iter().find_map(|h| h.name.clone()).unwrap_or(stem_name);
        let mut params: Vec<Param> = Vec::new();
        let mut secrets: Vec<String> = Vec::new();
        for h in &hs {
            for p in &h.params {
                if !params.iter().any(|x| x.name == p.name) {
                    params.push(p.clone());
                }
            }
            for s in &h.secrets {
                if !secrets.contains(s) {
                    secrets.push(s.clone());
                }
            }
        }
        params.retain(|p| !secrets.contains(&p.name));
        let confirm = hs.iter().any(|h| h.confirm);
        let mut platforms: Vec<Platform> = Vec::new();
        for (c, h) in files.iter().zip(&hs) {
            for p in h
                .platforms
                .clone()
                .unwrap_or_else(|| c.runtime.default_platforms())
            {
                if !platforms.contains(&p) {
                    platforms.push(p);
                }
            }
        }
        let workspace_id = hs
            .iter()
            .find_map(|h| h.workspace.as_deref())
            .and_then(|w| resolve_workspace(&workspaces, w))
            .or_else(|| files.iter().find_map(|c| c.file_ws));

        let values = params![
            name,
            first.runtime.as_str(),
            to_json(&platforms),
            to_json(&params),
            to_json(&secrets),
            workspace_id,
            confirm,
            first.file_id
        ];
        let script_id = match script_id {
            Some(id) => {
                tx.execute(
                    "UPDATE scripts SET name = ?1, runtime = ?2, platforms_json = ?3,
                            params_json = ?4, secrets_json = ?5, workspace_id = ?6,
                            confirm = ?7, file_id = ?8
                      WHERE id = ?9",
                    params![
                        values[0], values[1], values[2], values[3], values[4], values[5],
                        values[6], values[7], id
                    ],
                )?;
                id
            }
            None => {
                tx.execute(
                    "INSERT INTO scripts (name, runtime, platforms_json, params_json,
                                          secrets_json, workspace_id, confirm, file_id)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    values,
                )?;
                stats.added += 1;
                tx.last_insert_rowid()
            }
        };
        // Other scripts these files belonged to are merged into this one.
        for other in existing.iter().filter(|id| **id != script_id) {
            tx.execute(
                "UPDATE script_runs SET script_id = ?1 WHERE script_id = ?2",
                params![script_id, other],
            )?;
            tx.execute(
                "UPDATE script_files SET script_id = ?1 WHERE script_id = ?2",
                params![script_id, other],
            )?;
        }
        keep_scripts.insert(script_id);
        for c in &files {
            keep_files.insert(c.file_id);
            tx.execute(
                "INSERT INTO script_files (file_id, script_id, runtime, mtime, header_json)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT (file_id) DO UPDATE SET script_id = ?2, runtime = ?3, mtime = ?4,
                                                     header_json = ?5",
                params![
                    c.file_id,
                    script_id,
                    c.runtime.as_str(),
                    c.mtime,
                    to_json(&headers[&c.file_id])
                ],
            )?;
        }
    }

    // 4. Files no longer in a script folder (or missing), then file scripts
    //    left without files.
    for file_id in known.keys().filter(|id| !keep_files.contains(id)) {
        tx.execute("DELETE FROM script_files WHERE file_id = ?1", [file_id])?;
    }
    stats.removed = tx.execute(
        "DELETE FROM scripts WHERE command IS NULL
            AND NOT EXISTS (SELECT 1 FROM script_files sf WHERE sf.script_id = scripts.id)",
        [],
    )?;
    stats.scripts = keep_scripts.len();
    tx.commit()?;
    Ok(stats)
}

// ---------------------------------------------------------------- commands

fn clean_name(raw: &str) -> AppResult<String> {
    let n = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if n.is_empty() {
        return Err(AppError::Invalid("A command needs a name".into()));
    }
    if n.chars().count() > NAME_MAX {
        return Err(AppError::Invalid(format!(
            "A name can be at most {NAME_MAX} characters"
        )));
    }
    Ok(n)
}

struct CleanCommand {
    name: String,
    command: String,
    params: Vec<Param>,
    secrets: Vec<String>,
    platforms: Vec<Platform>,
}

fn clean_command(conn: &Connection, input: &CommandInput) -> AppResult<CleanCommand> {
    let name = clean_name(&input.name)?;
    let command = input.command.trim().to_string();
    if command.is_empty() {
        return Err(AppError::Invalid("The command is empty".into()));
    }
    if command.len() > COMMAND_MAX {
        return Err(AppError::Invalid("That command is too long".into()));
    }
    let mut params: Vec<Param> = Vec::new();
    for p in &input.params {
        let n = header::env_name(&p.name).ok_or_else(|| {
            AppError::Invalid(format!("“{}” isn't a parameter name", p.name.trim()))
        })?;
        if params.iter().any(|x| x.name == n) {
            return Err(AppError::Invalid(format!("{n} is listed twice")));
        }
        params.push(Param {
            name: n,
            default: p.default.clone(),
        });
    }
    let mut secrets: Vec<String> = Vec::new();
    for s in &input.secrets {
        let n = header::env_name(s)
            .ok_or_else(|| AppError::Invalid(format!("“{}” isn't a secret name", s.trim())))?;
        if secrets.contains(&n) || params.iter().any(|p| p.name == n) {
            return Err(AppError::Invalid(format!("{n} is listed twice")));
        }
        secrets.push(n);
    }
    let platforms = match &input.platforms {
        Some(p) if p.is_empty() => {
            return Err(AppError::Invalid(
                "Pick at least one platform for the command".into(),
            ));
        }
        Some(p) => p.clone(),
        None => Runtime::Command.default_platforms(),
    };
    crate::files::ensure_workspace(conn, input.workspace_id)?;
    Ok(CleanCommand {
        name,
        command,
        params,
        secrets,
        platforms,
    })
}

pub fn create_command(conn: &mut Connection, input: CommandInput) -> AppResult<Script> {
    let c = clean_command(conn, &input)?;
    conn.execute(
        "INSERT INTO scripts (name, runtime, command, platforms_json, params_json, secrets_json,
                              workspace_id, confirm)
         VALUES (?1, 'command', ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            c.name,
            c.command,
            to_json(&c.platforms),
            to_json(&c.params),
            to_json(&c.secrets),
            input.workspace_id,
            input.confirm
        ],
    )?;
    get(conn, conn.last_insert_rowid())
}

fn ensure_command(conn: &Connection, id: i64) -> AppResult<()> {
    let is_command: Option<bool> = conn
        .query_row(
            "SELECT command IS NOT NULL FROM scripts WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    match is_command {
        None => Err(AppError::NotFound(format!("Script {id} not found"))),
        Some(false) => Err(AppError::Invalid(
            "This script is a file: edit the file itself".into(),
        )),
        Some(true) => Ok(()),
    }
}

pub fn update_command(conn: &mut Connection, id: i64, input: CommandInput) -> AppResult<Script> {
    ensure_command(conn, id)?;
    let c = clean_command(conn, &input)?;
    conn.execute(
        "UPDATE scripts SET name = ?1, command = ?2, platforms_json = ?3, params_json = ?4,
                secrets_json = ?5, workspace_id = ?6, confirm = ?7
          WHERE id = ?8",
        params![
            c.name,
            c.command,
            to_json(&c.platforms),
            to_json(&c.params),
            to_json(&c.secrets),
            input.workspace_id,
            input.confirm,
            id
        ],
    )?;
    get(conn, id)
}

/// Deletes a saved command and its run history. File scripts go away only
/// when their files do.
pub fn delete_command(conn: &Connection, id: i64) -> AppResult<()> {
    ensure_command(conn, id)?;
    conn.execute("DELETE FROM scripts WHERE id = ?1", [id])?;
    Ok(())
}
