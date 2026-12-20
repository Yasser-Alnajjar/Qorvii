//! Sync between one person's devices through a folder they pick in their own
//! cloud (iCloud Drive, Dropbox, OneDrive...). There is no server and no account.
//!
//! - Each device writes one file of its own, `Qorvii Sync/devices/<device>.json`,
//!   and never touches another device's file, so the cloud never has two
//!   devices writing one file at once.
//! - The file holds the device's workspaces (name, colour, archived), tasks and
//!   notes, and what it deleted. A workspace's env and secrets never leave the
//!   device; neither do folders, files and scripts, whose paths differ per device.
//! - Reading the other devices' files, the latest change of each thing wins
//!   (`changed_at`, kept by triggers in the database), and a deletion wins over
//!   any change made before it.
//! - Two workspaces made apart with the same name are one: both devices keep
//!   the lower id. A task or note finds its workspace by id, then by name, and
//!   goes to "General" when it has none here (an older version wrote it, or
//!   its workspace was deleted after it changed).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::settings;

pub const FOLDER_KEY: &str = "sync_folder";
const DEVICE_KEY: &str = "sync_device";
const LAST_KEY: &str = "sync_last_at";
/// The folder Qorvii makes inside the one the user picks.
pub const DIR_NAME: &str = "Qorvii Sync";
const FORMAT: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceRec {
    pub uid: String,
    pub name: String,
    pub color: Option<String>,
    pub status: String,
    pub changed_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TaskRec {
    pub uid: String,
    pub title: String,
    pub status: String,
    pub priority: i64,
    pub due: Option<String>,
    pub due_time: Option<String>,
    pub notes: Option<String>,
    pub sort: i64,
    pub workspace_uid: Option<String>,
    pub workspace_name: Option<String>,
    pub created_at: String,
    pub changed_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NoteRec {
    pub uid: String,
    pub title: String,
    pub kind: String,
    pub body: String,
    pub workspace_uid: Option<String>,
    pub workspace_name: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub changed_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Deleted {
    pub kind: String,
    pub uid: String,
    pub deleted_at: String,
}

/// One device's file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Snapshot {
    pub format: u32,
    pub device: String,
    pub device_name: String,
    pub workspaces: Vec<WorkspaceRec>,
    pub tasks: Vec<TaskRec>,
    pub notes: Vec<NoteRec>,
    pub deleted: Vec<Deleted>,
}

/// What a sync did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Report {
    /// Other devices whose files were read.
    pub devices: usize,
    /// Things added, changed or deleted here from another device.
    pub applied: usize,
    /// Files that couldn't be read this time (often a file the cloud is still
    /// downloading); they are tried again next time.
    pub skipped: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Status {
    /// The folder picked, or None when sync is off.
    pub folder: Option<String>,
    pub device_name: String,
    pub last_at: Option<String>,
    /// Why the last round failed, until one succeeds.
    pub error: Option<String>,
    /// Other devices seen in the folder last time.
    pub devices: usize,
}

/// The last round's outcome, for the Settings card.
static LAST: Mutex<Option<Result<usize, String>>> = Mutex::new(None);

/// How often the background round runs.
pub const EVERY: Duration = Duration::from_secs(30);

// ------------------------------------------------------------------ settings

pub fn folder(conn: &Connection) -> AppResult<Option<PathBuf>> {
    Ok(settings::read(conn, FOLDER_KEY)?
        .filter(|s| !s.is_empty())
        .map(PathBuf::from))
}

/// Picks the folder (`None` turns sync off). Nothing in the folder is removed.
pub fn set_folder(conn: &Connection, path: Option<&str>) -> AppResult<()> {
    match path.map(str::trim).filter(|p| !p.is_empty()) {
        Some(p) => {
            if !Path::new(p).is_dir() {
                return Err(AppError::Invalid(format!("{p} isn't a folder")));
            }
            settings::write(conn, FOLDER_KEY, p)
        }
        None => settings::write(conn, FOLDER_KEY, ""),
    }
}

/// This device's id in the sync folder: made once, random.
pub fn device_id(conn: &Connection) -> AppResult<String> {
    if let Some(id) = settings::read(conn, DEVICE_KEY)?.filter(|s| !s.is_empty()) {
        return Ok(id);
    }
    let id: String = conn.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0))?;
    settings::write(conn, DEVICE_KEY, &id)?;
    Ok(id)
}

/// The computer's name, so a person can tell their devices' files apart.
pub fn device_name() -> String {
    std::env::var("COMPUTERNAME")
        .ok()
        .or_else(|| {
            let out = std::process::Command::new("hostname").output().ok()?;
            Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "This computer".into())
}

pub fn status(conn: &Connection) -> AppResult<Status> {
    // One lock, read once: locking it twice in one expression would wait on itself.
    let last = LAST.lock()?.clone();
    Ok(Status {
        folder: folder(conn)?.map(|p| p.to_string_lossy().into_owned()),
        device_name: device_name(),
        last_at: settings::read(conn, LAST_KEY)?.filter(|s| !s.is_empty()),
        error: last.clone().and_then(Result::err),
        devices: last.and_then(Result::ok).unwrap_or(0),
    })
}

// -------------------------------------------------------------------- export

/// Everything of this device that syncs.
pub fn snapshot(conn: &Connection, device: &str, device_name: &str) -> AppResult<Snapshot> {
    let workspaces = conn
        .prepare("SELECT uid, name, color, status, changed_at FROM workspaces ORDER BY uid")?
        .query_map([], |r| {
            Ok(WorkspaceRec {
                uid: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
                status: r.get(3)?,
                changed_at: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    let tasks = conn
        .prepare(
            "SELECT t.uid, t.title, t.status, t.priority, t.due, t.due_time, t.notes, t.sort,
                    w.uid, w.name, t.created_at, t.changed_at
               FROM tasks t LEFT JOIN workspaces w ON w.id = t.workspace_id
              ORDER BY t.uid",
        )?
        .query_map([], |r| {
            Ok(TaskRec {
                uid: r.get(0)?,
                title: r.get(1)?,
                status: r.get(2)?,
                priority: r.get(3)?,
                due: r.get(4)?,
                due_time: r.get(5)?,
                notes: r.get(6)?,
                sort: r.get(7)?,
                workspace_uid: r.get(8)?,
                workspace_name: r.get(9)?,
                created_at: r.get(10)?,
                changed_at: r.get(11)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    let notes = conn
        .prepare(
            "SELECT n.uid, n.title, n.kind, n.body, w.uid, w.name, n.created_at, n.updated_at, n.changed_at
               FROM notes n LEFT JOIN workspaces w ON w.id = n.workspace_id
              ORDER BY n.uid",
        )?
        .query_map([], |r| {
            Ok(NoteRec {
                uid: r.get(0)?,
                title: r.get(1)?,
                kind: r.get(2)?,
                body: r.get(3)?,
                workspace_uid: r.get(4)?,
                workspace_name: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
                changed_at: r.get(8)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    let deleted = conn
        .prepare("SELECT kind, uid, deleted_at FROM sync_deleted ORDER BY kind, uid")?
        .query_map([], |r| {
            Ok(Deleted {
                kind: r.get(0)?,
                uid: r.get(1)?,
                deleted_at: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(Snapshot {
        format: FORMAT,
        device: device.into(),
        device_name: device_name.into(),
        workspaces,
        tasks,
        notes,
        deleted,
    })
}

fn devices_dir(folder: &Path) -> PathBuf {
    folder.join(DIR_NAME).join("devices")
}

/// Writes this device's file, only when what it holds changed, so the cloud
/// doesn't upload the same thing again and again. Write, then rename: a
/// reader never sees half a file from this device.
pub fn write_snapshot(folder: &Path, snap: &Snapshot) -> AppResult<bool> {
    let dir = devices_dir(folder);
    std::fs::create_dir_all(&dir)?;
    let path = dir.join(format!("{}.json", snap.device));
    let json = serde_json::to_vec_pretty(snap).map_err(|e| AppError::Internal(e.to_string()))?;
    if std::fs::read(&path).is_ok_and(|old| old == json) {
        return Ok(false);
    }
    let tmp = dir.join(format!(".{}.json.tmp", snap.device));
    std::fs::write(&tmp, &json)?;
    std::fs::rename(&tmp, &path)?;
    Ok(true)
}

/// The other devices' files. One that can't be read now is named in `skipped`.
pub fn read_others(folder: &Path, device: &str) -> AppResult<(Vec<Snapshot>, Vec<String>)> {
    let dir = devices_dir(folder);
    let mut out = Vec::new();
    let mut skipped = Vec::new();
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Ok((out, skipped));
    };
    for e in entries.flatten() {
        let path = e.path();
        let name = e.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || path.extension().is_none_or(|x| x != "json") {
            continue;
        }
        let parsed = std::fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice::<Snapshot>(&b).ok())
            .filter(|s| s.format <= FORMAT);
        match parsed {
            // A cloud's "conflicted copy" of this device's own file is an older
            // version of it: nothing to learn from.
            Some(s) if s.device == device => {}
            Some(s) => out.push(s),
            None => skipped.push(name),
        }
    }
    Ok((out, skipped))
}

// --------------------------------------------------------------------- merge

/// Keeps the latest version of each thing across the devices' files.
fn latest<T: Clone>(
    items: impl Iterator<Item = T>,
    key: impl Fn(&T) -> (String, String),
) -> Vec<T> {
    let mut best: HashMap<String, (String, T)> = HashMap::new();
    for item in items {
        let (uid, at) = key(&item);
        match best.get(&uid) {
            Some((have, _)) if *have >= at => {}
            _ => {
                best.insert(uid, (at, item));
            }
        }
    }
    let mut v: Vec<(String, T)> = best.into_values().collect();
    v.sort_by(|a, b| a.0.cmp(&b.0));
    v.into_iter().map(|(_, t)| t).collect()
}

fn table(kind: &str) -> &'static str {
    match kind {
        "workspace" => "workspaces",
        "task" => "tasks",
        _ => "notes",
    }
}

fn changed_at(tx: &Transaction, kind: &str, uid: &str) -> AppResult<Option<String>> {
    Ok(tx
        .query_row(
            &format!("SELECT changed_at FROM {} WHERE uid = ?1", table(kind)),
            [uid],
            |r| r.get(0),
        )
        .optional()?)
}

fn deleted_at(tx: &Transaction, kind: &str, uid: &str) -> AppResult<Option<String>> {
    Ok(tx
        .query_row(
            "SELECT deleted_at FROM sync_deleted WHERE kind = ?1 AND uid = ?2",
            [kind, uid],
            |r| r.get(0),
        )
        .optional()?)
}

/// Should a change made at `at` on another device be taken here?
fn newer(tx: &Transaction, kind: &str, uid: &str, at: &str) -> AppResult<bool> {
    if deleted_at(tx, kind, uid)?.is_some_and(|d| d.as_str() >= at) {
        return Ok(false);
    }
    Ok(changed_at(tx, kind, uid)?.is_none_or(|have| have.as_str() < at))
}

/// Takes the other devices' changes into this database. Returns how many
/// things changed here.
pub fn apply(conn: &mut Connection, others: &[Snapshot]) -> AppResult<usize> {
    let tx = conn.transaction()?;
    let mut n = 0;

    // Deletions first: a thing deleted anywhere after its last change goes.
    let deletions = latest(others.iter().flat_map(|s| s.deleted.iter().cloned()), |d| {
        (format!("{}:{}", d.kind, d.uid), d.deleted_at.clone())
    });
    for d in &deletions {
        if !matches!(d.kind.as_str(), "workspace" | "task" | "note") {
            continue;
        }
        let gone = match changed_at(&tx, &d.kind, &d.uid)? {
            Some(have) if have <= d.deleted_at => {
                tx.execute(
                    &format!("DELETE FROM {} WHERE uid = ?1", table(&d.kind)),
                    [&d.uid],
                )?;
                true
            }
            _ => false,
        };
        n += usize::from(gone);
        // Remembered with the other device's time, so it isn't newer than it was.
        tx.execute(
            "INSERT INTO sync_deleted (kind, uid, deleted_at) VALUES (?1, ?2, ?3)
             ON CONFLICT (kind, uid) DO UPDATE SET deleted_at = max(deleted_at, excluded.deleted_at)",
            params![d.kind, d.uid, d.deleted_at],
        )?;
        if gone {
            tx.execute(
                "UPDATE sync_deleted SET deleted_at = ?3 WHERE kind = ?1 AND uid = ?2",
                params![d.kind, d.uid, d.deleted_at],
            )?;
        }
    }

    let workspaces = latest(
        others.iter().flat_map(|s| s.workspaces.iter().cloned()),
        |w| (w.uid.clone(), w.changed_at.clone()),
    );
    for w in &workspaces {
        if !newer(&tx, "workspace", &w.uid, &w.changed_at)? {
            continue;
        }
        let status = if w.status == "archived" {
            "archived"
        } else {
            "active"
        };
        let same_name: Option<(i64, String)> = tx
            .query_row(
                "SELECT id, uid FROM workspaces WHERE name = ?1 COLLATE NOCASE AND uid IS NOT ?2",
                params![w.name, w.uid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let exists = changed_at(&tx, "workspace", &w.uid)?.is_some();
        match (exists, same_name) {
            (true, None) => {
                tx.execute(
                    "UPDATE workspaces SET name = ?2, color = ?3, status = ?4, changed_at = ?5 WHERE uid = ?1",
                    params![w.uid, w.name, w.color, status, w.changed_at],
                )?;
            }
            // Renamed there to a name another workspace has here: keep this
            // device's name; the colour and archive state still follow.
            (true, Some(_)) => {
                tx.execute(
                    "UPDATE workspaces SET color = ?2, status = ?3, changed_at = ?4 WHERE uid = ?1",
                    params![w.uid, w.color, status, w.changed_at],
                )?;
            }
            // Made on both devices apart: one workspace, with the lower id.
            (false, Some((id, local_uid))) => {
                if w.uid < local_uid {
                    tx.execute(
                        "UPDATE workspaces SET uid = ?2 WHERE id = ?1",
                        params![id, w.uid],
                    )?;
                }
            }
            (false, None) => {
                tx.execute(
                    "INSERT INTO workspaces (name, color, status, uid, changed_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![w.name, w.color, status, w.uid, w.changed_at],
                )?;
            }
        }
        n += 1;
    }

    // A task or note's workspace: by id, else by name (a workspace merged by
    // name has another id on the device that wrote it), else General.
    let ws_id = |tx: &Transaction, uid: &Option<String>, name: &Option<String>| -> AppResult<i64> {
        if let Some(u) = uid
            && let Some(id) = tx
                .query_row("SELECT id FROM workspaces WHERE uid = ?1", [u], |r| {
                    r.get(0)
                })
                .optional()?
        {
            return Ok(id);
        }
        if let Some(nm) = name
            && let Some(id) = tx
                .query_row(
                    "SELECT id FROM workspaces WHERE name = ?1 COLLATE NOCASE",
                    [nm],
                    |r| r.get(0),
                )
                .optional()?
        {
            return Ok(id);
        }
        crate::workspaces::general(tx)
    };

    let tasks = latest(others.iter().flat_map(|s| s.tasks.iter().cloned()), |t| {
        (t.uid.clone(), t.changed_at.clone())
    });
    for t in &tasks {
        if !newer(&tx, "task", &t.uid, &t.changed_at)? {
            continue;
        }
        let ws = ws_id(&tx, &t.workspace_uid, &t.workspace_name)?;
        let status = match t.status.as_str() {
            "in_progress" | "done" => t.status.as_str(),
            _ => "todo",
        };
        let priority = t.priority.clamp(1, 3);
        let updated = tx.execute(
            "UPDATE tasks SET title = ?2, status = ?3, priority = ?4, due = ?5, due_time = ?6, notes = ?7,
                              sort = ?8, workspace_id = ?9, changed_at = ?10, updated_at = datetime('now')
              WHERE uid = ?1",
            params![t.uid, t.title, status, priority, t.due, t.due_time, t.notes, t.sort, ws, t.changed_at],
        )?;
        if updated == 0 {
            tx.execute(
                "INSERT INTO tasks (uid, title, status, priority, due, due_time, notes, sort, workspace_id,
                                    created_at, changed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![t.uid, t.title, status, priority, t.due, t.due_time, t.notes, t.sort, ws, t.created_at, t.changed_at],
            )?;
        }
        n += 1;
    }

    let notes = latest(others.iter().flat_map(|s| s.notes.iter().cloned()), |x| {
        (x.uid.clone(), x.changed_at.clone())
    });
    for x in &notes {
        if !newer(&tx, "note", &x.uid, &x.changed_at)? {
            continue;
        }
        let ws = ws_id(&tx, &x.workspace_uid, &x.workspace_name)?;
        let kind = if x.kind == "diagram" {
            "diagram"
        } else {
            "markdown"
        };
        let updated = tx.execute(
            "UPDATE notes SET title = ?2, kind = ?3, body = ?4, workspace_id = ?5, updated_at = ?6, changed_at = ?7
              WHERE uid = ?1",
            params![x.uid, x.title, kind, x.body, ws, x.updated_at, x.changed_at],
        )?;
        if updated == 0 {
            tx.execute(
                "INSERT INTO notes (uid, title, kind, body, workspace_id, created_at, updated_at, changed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![x.uid, x.title, kind, x.body, ws, x.created_at, x.updated_at, x.changed_at],
            )?;
        }
        n += 1;
    }

    tx.commit()?;
    Ok(n)
}

/// One round: take the other devices' changes, then write this device's file.
pub fn run(conn: &mut Connection, folder: &Path) -> AppResult<Report> {
    if !folder.is_dir() {
        return Err(AppError::NotFound(format!(
            "The sync folder {} isn't there. Is the drive or cloud folder available?",
            folder.display()
        )));
    }
    let device = device_id(conn)?;
    let (others, skipped) = read_others(folder, &device)?;
    let applied = apply(conn, &others)?;
    let snap = snapshot(conn, &device, &device_name())?;
    write_snapshot(folder, &snap)?;
    let now: String = conn.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now')", [], |r| {
        r.get(0)
    })?;
    settings::write(conn, LAST_KEY, &now)?;
    Ok(Report {
        devices: others.len(),
        applied,
        skipped,
    })
}

/// One round on the app's database, when a folder is picked. Remembers the
/// outcome for [`status`]. None when sync is off.
pub fn once(db: &crate::db::Db) -> Option<AppResult<Report>> {
    let folder = db.blocking(|c| folder(c)).ok().flatten()?;
    let result = db.blocking(|c| run(c, &folder));
    if let Ok(mut last) = LAST.lock() {
        *last = Some(match &result {
            Ok(r) => Ok(r.devices),
            Err(e) => Err(e.to_string()),
        });
    }
    Some(result)
}

/// Syncs every [`EVERY`] while the app runs, and tells the window when
/// another device's changes came in. Runs until the app exits.
pub fn background(db: crate::db::Db, app: tauri::AppHandle) {
    use tauri::Emitter;
    loop {
        if let Some(Ok(r)) = once(&db)
            && r.applied > 0
        {
            let _ = app.emit(crate::db::EVENT_EXTERNAL_CHANGE, ());
        }
        std::thread::sleep(EVERY);
    }
}

#[cfg(test)]
mod tests;
