//! Workspaces: a name, a colour and an Env (key/value pairs scripts read).
//!
//! Archiving puts a workspace away and can always be undone; deleting removes
//! it for good. Its files, scripts and tasks are kept, just without a
//! workspace. Names are unique without regard to case, archived workspaces
//! included.
//!
//! Every function takes a plain `Connection` so tests can run them directly;
//! the Tauri commands wrap them in `Db::call`.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

pub const NAME_MAX: usize = 60;
pub const ENV_KEY_MAX: usize = 128;
pub const ENV_VALUE_MAX: usize = 8 * 1024;
pub const ENV_MAX_VARS: usize = 200;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EnvVar {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Workspace {
    pub id: i64,
    pub name: String,
    /// `#rrggbb`, lower case.
    pub color: Option<String>,
    pub archived: bool,
    /// In the order the user entered them.
    pub env: Vec<EnvVar>,
    pub file_count: i64,
    pub script_count: i64,
    /// Folders linked to the workspace.
    pub folder_count: i64,
    pub created_at: String,
    /// The saved template its files follow, if it has one.
    pub template_id: Option<i64>,
    /// Its own ignore lines, applied inside every folder linked to it.
    pub ignore: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewWorkspace {
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub env: Vec<EnvVar>,
}

/// Only the fields that are present change.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct WorkspacePatch {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub env: Option<Vec<EnvVar>>,
}

const SELECT: &str = "
    SELECT w.id, w.name, w.color, w.status, w.env_json, w.created_at,
           (SELECT count(*) FROM files f
             WHERE f.workspace_id = w.id AND f.missing_since IS NULL),
           (SELECT count(*) FROM scripts s WHERE s.workspace_id = w.id),
           (SELECT count(*) FROM workspace_folders wf WHERE wf.workspace_id = w.id),
           w.template_id, w.ignore_json
    FROM workspaces w";

fn from_row(r: &Row) -> rusqlite::Result<(Workspace, String)> {
    let status: String = r.get(3)?;
    let ignore_json: String = r.get(10)?;
    Ok((
        Workspace {
            id: r.get(0)?,
            name: r.get(1)?,
            color: r.get(2)?,
            archived: status == "archived",
            env: Vec::new(),
            created_at: r.get(5)?,
            file_count: r.get(6)?,
            script_count: r.get(7)?,
            folder_count: r.get(8)?,
            template_id: r.get(9)?,
            ignore: serde_json::from_str(&ignore_json).unwrap_or_default(),
        },
        r.get(4)?,
    ))
}

fn with_env((mut ws, env_json): (Workspace, String)) -> AppResult<Workspace> {
    ws.env = env_from_json(&env_json)?;
    Ok(ws)
}

/// Active and archived workspaces, sorted by name. The UI splits them.
pub fn list(conn: &Connection) -> AppResult<Vec<Workspace>> {
    let mut stmt = conn.prepare(&format!("{SELECT} ORDER BY w.name COLLATE NOCASE, w.id"))?;
    let rows = stmt.query_map([], from_row)?;
    rows.map(|r| with_env(r?)).collect()
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Workspace> {
    let row = conn
        .query_row(&format!("{SELECT} WHERE w.id = ?1"), [id], from_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("Workspace {id} not found")))?;
    with_env(row)
}

pub fn create(conn: &mut Connection, input: NewWorkspace) -> AppResult<Workspace> {
    let name = clean_name(&input.name)?;
    let color = input.color.as_deref().map(clean_color).transpose()?;
    let env_json = env_to_json(&input.env)?;

    let tx = conn.transaction()?;
    ensure_name_free(&tx, &name, None)?;
    tx.execute(
        "INSERT INTO workspaces (name, color, env_json) VALUES (?1, ?2, ?3)",
        params![name, color, env_json],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get(conn, id)
}

pub fn update(conn: &mut Connection, id: i64, patch: WorkspacePatch) -> AppResult<Workspace> {
    let name = patch.name.as_deref().map(clean_name).transpose()?;
    let color = patch.color.as_deref().map(clean_color).transpose()?;
    let env_json = patch.env.as_deref().map(env_to_json).transpose()?;

    let tx = conn.transaction()?;
    ensure_exists(&tx, id)?;
    if let Some(name) = &name {
        ensure_name_free(&tx, name, Some(id))?;
        tx.execute(
            "UPDATE workspaces SET name = ?1 WHERE id = ?2",
            params![name, id],
        )?;
    }
    if let Some(color) = &color {
        tx.execute(
            "UPDATE workspaces SET color = ?1 WHERE id = ?2",
            params![color, id],
        )?;
    }
    if let Some(env_json) = &env_json {
        tx.execute(
            "UPDATE workspaces SET env_json = ?1 WHERE id = ?2",
            params![env_json, id],
        )?;
    }
    tx.commit()?;
    get(conn, id)
}

/// Picks (or, with `None`, clears) the saved template a workspace uses.
pub fn set_template(conn: &Connection, id: i64, template_id: Option<i64>) -> AppResult<Workspace> {
    ensure_exists(conn, id)?;
    if let Some(t) = template_id {
        crate::organizer::templates::ensure_exists(conn, t)?;
    }
    conn.execute(
        "UPDATE workspaces SET template_id = ?1 WHERE id = ?2",
        params![template_id, id],
    )?;
    get(conn, id)
}

/// Saves a workspace's own ignore list, cleaned like the global one.
pub fn set_ignore(conn: &Connection, id: i64, patterns: Vec<String>) -> AppResult<Workspace> {
    ensure_exists(conn, id)?;
    let patterns = crate::indexer::ignore::clean(patterns)?;
    let json = serde_json::to_string(&patterns)
        .map_err(|e| AppError::Internal(format!("Ignore list: {e}")))?;
    conn.execute(
        "UPDATE workspaces SET ignore_json = ?1 WHERE id = ?2",
        params![json, id],
    )?;
    get(conn, id)
}

/// The added folders that hold a folder linked to the workspace, if the
/// workspace has its own ignore list: those need a rescan when it, or a link
/// to it, changes. Empty for a workspace without one.
pub fn roots_to_rescan(conn: &Connection, id: i64) -> AppResult<Vec<i64>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT wf.root_id FROM workspace_folders wf
           JOIN workspaces w ON w.id = wf.workspace_id
          WHERE wf.workspace_id = ?1 AND w.ignore_json <> '[]'",
    )?;
    let ids = stmt.query_map([id], |r| r.get(0))?;
    Ok(ids.collect::<Result<_, _>>()?)
}

/// Whether the workspace has its own ignore list.
pub fn has_ignore(conn: &Connection, id: i64) -> AppResult<bool> {
    Ok(conn
        .query_row(
            "SELECT 1 FROM workspaces WHERE id = ?1 AND ignore_json <> '[]'",
            [id],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

pub fn set_archived(conn: &Connection, id: i64, archived: bool) -> AppResult<Workspace> {
    let status = if archived { "archived" } else { "active" };
    let n = conn.execute(
        "UPDATE workspaces SET status = ?1 WHERE id = ?2",
        params![status, id],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("Workspace {id} not found")));
    }
    get(conn, id)
}

/// The name of the workspace that holds what has no other.
pub const GENERAL: &str = "General";

/// The id of the "General" workspace, made if there is none.
pub fn general(conn: &Connection) -> AppResult<i64> {
    if let Some(id) = conn
        .query_row(
            "SELECT id FROM workspaces WHERE name = ?1 COLLATE NOCASE",
            [GENERAL],
            |r| r.get(0),
        )
        .optional()?
    {
        return Ok(id);
    }
    conn.execute(
        "INSERT INTO workspaces (name, color) VALUES (?1, '#64748b')",
        [GENERAL],
    )?;
    Ok(conn.last_insert_rowid())
}

/// What deleting a workspace takes with it, for the confirmation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeleteImpact {
    pub tasks: i64,
    pub notes: i64,
    pub scripts: i64,
    /// Added folders that are linked to this workspace only, so Qorvii stops
    /// indexing them (nothing on disk changes).
    pub folders: i64,
}

pub fn delete_impact(conn: &Connection, id: i64) -> AppResult<DeleteImpact> {
    ensure_exists(conn, id)?;
    Ok(conn.query_row(
        "SELECT (SELECT count(*) FROM tasks WHERE workspace_id = ?1),
                (SELECT count(*) FROM notes WHERE workspace_id = ?1),
                (SELECT count(*) FROM scripts WHERE workspace_id = ?1),
                (SELECT count(DISTINCT wf.root_id) FROM workspace_folders wf
                  WHERE wf.workspace_id = ?1
                    AND NOT EXISTS (SELECT 1 FROM workspace_folders o
                                     WHERE o.root_id = wf.root_id AND o.workspace_id <> ?1))",
        [id],
        |r| {
            Ok(DeleteImpact {
                tasks: r.get(0)?,
                notes: r.get(1)?,
                scripts: r.get(2)?,
                folders: r.get(3)?,
            })
        },
    )?)
}

/// Deletes a workspace with its tasks, notes, scripts, linked
/// folders and organizer rules. Added folders left with no link are removed
/// from Qorvii (their metadata only: nothing on disk changes); their ids are
/// returned so the indexer can stop watching them.
pub fn delete(conn: &mut Connection, id: i64) -> AppResult<Vec<i64>> {
    let tx = conn.transaction()?;
    ensure_exists(&tx, id)?;
    let roots: Vec<i64> = tx
        .prepare("SELECT DISTINCT root_id FROM workspace_folders WHERE workspace_id = ?1")?
        .query_map([id], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    // Its scripts go too. A script file still in another workspace's folder
    // comes back there at the next script refresh.
    tx.execute("DELETE FROM scripts WHERE workspace_id = ?1", [id])?;
    tx.execute("DELETE FROM workspaces WHERE id = ?1", [id])?;
    let mut removed = Vec::new();
    for root in roots {
        let linked: bool = tx
            .prepare("SELECT 1 FROM workspace_folders WHERE root_id = ?1")?
            .exists([root])?;
        if linked {
            // Files it held follow the deepest link left.
            crate::files::assign::relabel_unowned(&tx, root)?;
        } else {
            tx.execute("DELETE FROM roots WHERE id = ?1", [root])?;
            removed.push(root);
        }
    }
    tx.commit()?;
    Ok(removed)
}

fn ensure_exists(conn: &Connection, id: i64) -> AppResult<()> {
    let found = conn
        .query_row("SELECT 1 FROM workspaces WHERE id = ?1", [id], |_| Ok(()))
        .optional()?;
    found.ok_or_else(|| AppError::NotFound(format!("Workspace {id} not found")))
}

fn ensure_name_free(conn: &Connection, name: &str, except: Option<i64>) -> AppResult<()> {
    let taken: Option<(String, String)> = conn
        .query_row(
            "SELECT name, status FROM workspaces
             WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2",
            params![name, except],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    match taken {
        None => Ok(()),
        Some((existing, status)) => {
            let archived = if status == "archived" {
                " (archived)"
            } else {
                ""
            };
            Err(AppError::Conflict(format!(
                "A workspace named “{existing}”{archived} already exists"
            )))
        }
    }
}

fn clean_name(raw: &str) -> AppResult<String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::Invalid("Name can't be empty".into()));
    }
    if name.chars().count() > NAME_MAX {
        return Err(AppError::Invalid(format!(
            "Name can be at most {NAME_MAX} characters"
        )));
    }
    if name.chars().any(char::is_control) {
        return Err(AppError::Invalid(
            "Name can't contain line breaks or tabs".into(),
        ));
    }
    Ok(name.to_string())
}

fn clean_color(raw: &str) -> AppResult<String> {
    let c = raw.trim();
    let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit());
    if !ok {
        return Err(AppError::Invalid(format!(
            "“{c}” isn't a colour like #0e8a7e"
        )));
    }
    Ok(c.to_ascii_lowercase())
}

pub fn valid_env_key(key: &str) -> bool {
    let mut chars = key.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn env_to_json(env: &[EnvVar]) -> AppResult<String> {
    if env.len() > ENV_MAX_VARS {
        return Err(AppError::Invalid(format!(
            "Env can hold at most {ENV_MAX_VARS} variables"
        )));
    }
    let mut map = serde_json::Map::new();
    for EnvVar { key, value } in env {
        let key = key.trim();
        if key.is_empty() {
            return Err(AppError::Invalid("Every variable needs a name".into()));
        }
        if key.len() > ENV_KEY_MAX || !valid_env_key(key) {
            return Err(AppError::Invalid(format!(
                "“{key}” isn't a valid name: use letters, digits and _, not starting with a digit"
            )));
        }
        if value.len() > ENV_VALUE_MAX {
            return Err(AppError::Invalid(format!("The value of {key} is too long")));
        }
        if map
            .insert(key.to_string(), serde_json::Value::String(value.clone()))
            .is_some()
        {
            return Err(AppError::Invalid(format!("{key} appears more than once")));
        }
    }
    serde_json::to_string(&map).map_err(|e| AppError::Internal(e.to_string()))
}

fn env_from_json(json: &str) -> AppResult<Vec<EnvVar>> {
    let map: serde_json::Map<String, serde_json::Value> = serde_json::from_str(json)
        .map_err(|e| AppError::Internal(format!("Workspace env is corrupt: {e}")))?;
    Ok(map
        .into_iter()
        .map(|(key, v)| EnvVar {
            key,
            value: match v {
                serde_json::Value::String(s) => s,
                other => other.to_string(),
            },
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn conn() -> Connection {
        let db = Db::open_in_memory().unwrap();
        db.into_connection()
    }

    fn new(name: &str) -> NewWorkspace {
        NewWorkspace {
            name: name.into(),
            color: None,
            env: vec![],
        }
    }

    fn env(pairs: &[(&str, &str)]) -> Vec<EnvVar> {
        pairs
            .iter()
            .map(|(k, v)| EnvVar {
                key: (*k).into(),
                value: (*v).into(),
            })
            .collect()
    }

    #[test]
    fn create_and_list() {
        let mut c = conn();
        let ws = create(
            &mut c,
            NewWorkspace {
                name: "  Orbit Payments ".into(),
                color: Some("#4C6EF5".into()),
                env: env(&[("API_URL", "https://x"), ("REGION", "eu")]),
            },
        )
        .unwrap();
        assert_eq!(ws.name, "Orbit Payments");
        assert_eq!(ws.color.as_deref(), Some("#4c6ef5"));
        assert!(!ws.archived);
        assert_eq!(ws.env, env(&[("API_URL", "https://x"), ("REGION", "eu")]));
        assert_eq!((ws.file_count, ws.script_count), (0, 0));

        create(&mut c, new("falcon Logistics")).unwrap();
        let names: Vec<_> = list(&c).unwrap().into_iter().map(|w| w.name).collect();
        assert_eq!(names, ["falcon Logistics", "Orbit Payments"]);
    }

    #[test]
    fn update_changes_only_given_fields() {
        let mut c = conn();
        let ws = create(
            &mut c,
            NewWorkspace {
                name: "Falcon".into(),
                color: Some("#0e8a7e".into()),
                env: env(&[("A", "1")]),
            },
        )
        .unwrap();

        let renamed = update(
            &mut c,
            ws.id,
            WorkspacePatch {
                name: Some("Falcon Logistics".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(renamed.name, "Falcon Logistics");
        assert_eq!(renamed.color.as_deref(), Some("#0e8a7e"));
        assert_eq!(renamed.env, env(&[("A", "1")]));

        let re_env = update(
            &mut c,
            ws.id,
            WorkspacePatch {
                color: Some("#c2410c".into()),
                env: Some(env(&[("Z", "last"), ("B", "")])),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(re_env.name, "Falcon Logistics");
        assert_eq!(re_env.color.as_deref(), Some("#c2410c"));
        // Order is the user's, not alphabetical.
        assert_eq!(re_env.env, env(&[("Z", "last"), ("B", "")]));
    }

    #[test]
    fn rename_to_own_name_in_other_case_is_allowed() {
        let mut c = conn();
        let ws = create(&mut c, new("falcon")).unwrap();
        let ws = update(
            &mut c,
            ws.id,
            WorkspacePatch {
                name: Some("Falcon".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(ws.name, "Falcon");
    }

    #[test]
    fn archive_and_unarchive() {
        let mut c = conn();
        let ws = create(&mut c, new("Delta Clinics")).unwrap();

        let archived = set_archived(&c, ws.id, true).unwrap();
        assert!(archived.archived);
        assert!(list(&c).unwrap()[0].archived);
        // Archiving twice is fine.
        assert!(set_archived(&c, ws.id, true).unwrap().archived);

        let back = set_archived(&c, ws.id, false).unwrap();
        assert!(!back.archived);
        assert_eq!(back.name, "Delta Clinics");
    }

    #[test]
    fn rejects_duplicate_names() {
        let mut c = conn();
        let a = create(&mut c, new("Falcon")).unwrap();
        let b = create(&mut c, new("Orbit")).unwrap();

        let err = create(&mut c, new("  FALCON ")).unwrap_err();
        assert_eq!(err.kind(), "conflict");
        assert_eq!(err.to_string(), "A workspace named “Falcon” already exists");

        let err = update(
            &mut c,
            b.id,
            WorkspacePatch {
                name: Some("falcon".into()),
                ..Default::default()
            },
        )
        .unwrap_err();
        assert_eq!(err.kind(), "conflict");

        // Archived workspaces still hold their name.
        set_archived(&c, a.id, true).unwrap();
        let err = create(&mut c, new("Falcon")).unwrap_err();
        assert_eq!(
            err.to_string(),
            "A workspace named “Falcon” (archived) already exists"
        );
        assert_eq!(list(&c).unwrap().len(), 2);
    }

    #[test]
    fn rejects_bad_input() {
        let mut c = conn();
        for name in ["", "   ", "a\nb", &"x".repeat(NAME_MAX + 1)] {
            assert_eq!(create(&mut c, new(name)).unwrap_err().kind(), "invalid");
        }
        for color in ["red", "#12345", "#12345g", "0e8a7e"] {
            let input = NewWorkspace {
                color: Some(color.into()),
                ..new("C")
            };
            assert_eq!(create(&mut c, input).unwrap_err().kind(), "invalid");
        }
        for bad in [
            env(&[("", "x")]),
            env(&[("1ABC", "x")]),
            env(&[("MY-VAR", "x")]),
            env(&[("A", "1"), (" A ", "2")]),
        ] {
            let input = NewWorkspace {
                env: bad,
                ..new("E")
            };
            assert_eq!(create(&mut c, input).unwrap_err().kind(), "invalid");
        }
        assert!(list(&c).unwrap().is_empty());
    }

    #[test]
    fn delete_takes_its_content_and_folders_only_it_had() {
        let mut c = conn();
        let ws = create(&mut c, new("Orbit")).unwrap().id;
        let other = create(&mut c, new("Nova")).unwrap().id;
        c.execute_batch(&format!(
            "INSERT INTO roots (id, path) VALUES (1, '/w'), (2, '/shared');
             INSERT INTO workspace_folders (workspace_id, root_id, rel_dir)
               VALUES ({ws}, 1, ''), ({other}, 2, ''), ({ws}, 2, 'orbit');
             INSERT INTO files (root_id, rel_path, name, workspace_id) VALUES
               (1, 'a.txt', 'a.txt', {ws}), (2, 'orbit/b.txt', 'b.txt', {ws}), (2, 'c.txt', 'c.txt', {other});
             INSERT INTO tasks (title, workspace_id) VALUES ('t', {ws}), ('keep', {other});
             INSERT INTO notes (title, kind, workspace_id) VALUES ('n', 'markdown', {ws});
             INSERT INTO scripts (name, runtime, command, workspace_id) VALUES ('s', 'command', 'ls', {ws});"
        ))
        .unwrap();
        let impact = delete_impact(&c, ws).unwrap();
        assert_eq!(
            impact,
            DeleteImpact {
                tasks: 1,
                notes: 1,
                scripts: 1,
                folders: 1
            }
        );
        assert_eq!(
            delete(&mut c, ws).unwrap(),
            vec![1],
            "only /w was its alone"
        );
        let count = |sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
        assert_eq!(count("SELECT count(*) FROM tasks"), 1);
        assert_eq!(count("SELECT count(*) FROM notes"), 0);
        assert_eq!(count("SELECT count(*) FROM scripts"), 0);
        assert_eq!(count("SELECT count(*) FROM roots"), 1);
        // The shared folder's file follows the link left: Nova's.
        assert_eq!(
            count(&format!(
                "SELECT count(*) FROM files WHERE workspace_id = {other}"
            )),
            2
        );
        assert_eq!(delete(&mut c, ws).unwrap_err().kind(), "not_found");
    }

    #[test]
    fn general_is_found_or_made_once() {
        let c = conn();
        let a = general(&c).unwrap();
        assert_eq!(general(&c).unwrap(), a);
        assert_eq!(get(&c, a).unwrap().name, GENERAL);
    }

    #[test]
    fn missing_workspace_is_not_found() {
        let mut c = conn();
        assert_eq!(get(&c, 99).unwrap_err().kind(), "not_found");
        assert_eq!(
            update(&mut c, 99, WorkspacePatch::default())
                .unwrap_err()
                .kind(),
            "not_found"
        );
        assert_eq!(set_archived(&c, 99, true).unwrap_err().kind(), "not_found");
    }

    #[test]
    fn counts_files_and_scripts() {
        let mut c = conn();
        let ws = create(&mut c, new("Falcon")).unwrap();
        c.execute_batch(&format!(
            "INSERT INTO roots (id, path) VALUES (1, '/w');
             INSERT INTO files (root_id, rel_path, name, workspace_id, missing_since) VALUES
               (1, 'a', 'a', {id}, NULL),
               (1, 'b', 'b', {id}, NULL),
               (1, 'gone', 'gone', {id}, datetime('now')),
               (1, 'other', 'other', NULL, NULL);
             INSERT INTO scripts (name, runtime, workspace_id) VALUES ('deploy', 'shell', {id});",
            id = ws.id
        ))
        .unwrap();
        let ws = get(&c, ws.id).unwrap();
        assert_eq!((ws.file_count, ws.script_count), (2, 1));
    }

    #[test]
    fn env_round_trips_non_string_values() {
        // Older or hand-edited rows may hold numbers; they read back as text.
        assert_eq!(
            env_from_json(r#"{"PORT":8080,"NAME":"x"}"#).unwrap(),
            env(&[("PORT", "8080"), ("NAME", "x")])
        );
        assert!(valid_env_key("_PRIVATE_1"));
        assert!(!valid_env_key("9LIVES"));
    }
}
