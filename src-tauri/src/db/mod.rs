//! Local SQLite database: one file in the app data folder, metadata only.
//!
//! Commands never touch the connection on the async runtime. They go through
//! [`Db::call`], which runs the work on a blocking thread so the UI never freezes.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// Ordered migrations. The database's `user_version` is the number applied so far.
/// Never edit one that has shipped: add a new file instead.
const MIGRATIONS: &[&str] = &[
    include_str!("migrations/0001_initial.sql"),
    include_str!("migrations/0002_tasks_independent.sql"),
    include_str!("migrations/0003_indexer.sql"),
    include_str!("migrations/0004_files_ui.sql"),
    include_str!("migrations/0005_scripts.sql"),
    include_str!("migrations/0006_organizer.sql"),
    include_str!("migrations/0007_task_due_time.sql"),
    include_str!("migrations/0008_notes.sql"),
    include_str!("migrations/0009_notes_workspace.sql"),
    include_str!("migrations/0010_templates.sql"),
    include_str!("migrations/0011_sync.sql"),
    include_str!("migrations/0012_workspace_ignore.sql"),
    include_str!("migrations/0013_workspace_owned.sql"),
    include_str!("migrations/0014_script_ignored.sql"),
];

pub const FILE_NAME: &str = "qorvii.db";

#[derive(Clone)]
pub struct Db {
    path: PathBuf,
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    pub fn open(dir: &Path) -> AppResult<Self> {
        std::fs::create_dir_all(dir)?;
        let path = dir.join(FILE_NAME);
        let mut conn = Connection::open(&path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        configure(&conn)?;
        migrate(&mut conn)?;
        Ok(Self {
            path,
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let mut conn = Connection::open_in_memory()?;
        configure(&conn)?;
        migrate(&mut conn)?;
        Ok(Self {
            path: PathBuf::from(":memory:"),
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    /// Takes the connection out of a test database so tests can use it directly.
    #[cfg(test)]
    pub fn into_connection(self) -> Connection {
        Arc::try_unwrap(self.conn)
            .expect("database still shared")
            .into_inner()
            .unwrap()
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Runs `f` with the connection on the current thread. For code that is
    /// already off the async runtime, such as the indexer's worker thread.
    pub fn blocking<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut conn = self.conn.lock()?;
        f(&mut conn)
    }

    /// Runs `f` with the connection on a blocking thread.
    pub async fn call<T, F>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&mut Connection) -> AppResult<T> + Send + 'static,
        T: Send + 'static,
    {
        let conn = Arc::clone(&self.conn);
        tauri::async_runtime::spawn_blocking(move || {
            let mut conn = conn.lock()?;
            f(&mut conn)
        })
        .await
        .map_err(AppError::from)?
    }
}

/// Event the window listens for when another process (the MCP server an AI
/// tool launched) has written to the database.
pub const EVENT_EXTERNAL_CHANGE: &str = "db://external-change";

/// Tells the window when another process commits to the database file.
///
/// SQLite's `data_version` changes on a connection only when a *different*
/// connection commits. All of the app's own writes share this one connection,
/// so a change here is always someone else's, and the app's own work (the
/// indexer's batches, say) never triggers it. Runs until the app exits.
pub fn watch_external_changes(db: Db, app: tauri::AppHandle) {
    use tauri::Emitter;
    let read = |db: &Db| {
        db.blocking(|c| Ok(c.pragma_query_value(None, "data_version", |r| r.get::<_, i64>(0))?))
    };
    let mut last = read(&db).ok();
    loop {
        std::thread::sleep(std::time::Duration::from_secs(1));
        let Ok(now) = read(&db) else { continue };
        if last != Some(now) {
            last = Some(now);
            let _ = app.emit(EVENT_EXTERNAL_CHANGE, ());
        }
    }
}

fn configure(conn: &Connection) -> rusqlite::Result<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    crate::files::category::register(conn)?;
    conn.busy_timeout(std::time::Duration::from_secs(5))
}

pub fn schema_version(conn: &Connection) -> rusqlite::Result<u32> {
    conn.pragma_query_value(None, "user_version", |r| r.get(0))
}

fn migrate(conn: &mut Connection) -> rusqlite::Result<()> {
    migrate_to(conn, MIGRATIONS.len())?;
    repair(conn)
}

/// A database can claim a version without having its change (for instance a
/// development build that recorded 0007 before the file had its final
/// content). Anything a migration adds is checked here and added if missing.
fn repair(conn: &Connection) -> rusqlite::Result<()> {
    let has_due_time = conn
        .prepare("SELECT 1 FROM pragma_table_info('tasks') WHERE name = 'due_time'")?
        .exists([])?;
    if !has_due_time {
        conn.execute_batch("ALTER TABLE tasks ADD COLUMN due_time TEXT")?;
    }
    let has_note_workspace = conn
        .prepare("SELECT 1 FROM pragma_table_info('notes') WHERE name = 'workspace_id'")?
        .exists([])?;
    if !has_note_workspace {
        conn.execute_batch(
            "ALTER TABLE notes ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE SET NULL;
             CREATE INDEX IF NOT EXISTS notes_by_workspace ON notes (workspace_id);",
        )?;
    }
    Ok(())
}

fn migrate_to(conn: &mut Connection, target: usize) -> rusqlite::Result<()> {
    let current = schema_version(conn)? as usize;
    for (i, sql) in MIGRATIONS.iter().enumerate().take(target).skip(current) {
        let tx = conn.transaction()?;
        if i == 12 {
            // 0013 rebuilds tasks and notes, so what an earlier migration
            // should have added must be there first.
            repair(&tx)?;
        }
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (i + 1) as u32)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fresh() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        conn
    }

    #[test]
    fn migrations_apply_and_are_idempotent() {
        let mut conn = fresh();
        migrate(&mut conn).unwrap();
        migrate(&mut conn).unwrap();
        assert_eq!(schema_version(&conn).unwrap() as usize, MIGRATIONS.len());
    }

    #[test]
    fn a_version_without_its_column_is_repaired() {
        let mut conn = fresh();
        migrate_to(&mut conn, 6).unwrap();
        // Recorded as 7 without 0007 having run.
        conn.pragma_update(None, "user_version", 7u32).unwrap();
        migrate(&mut conn).unwrap();
        conn.execute("INSERT INTO workspaces (id, name) VALUES (1, 'W')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO tasks (title, due_time, workspace_id) VALUES ('a', '09:30', 1)",
            [],
        )
        .unwrap();
    }

    #[test]
    fn task_status_is_constrained() {
        let mut conn = fresh();
        migrate(&mut conn).unwrap();
        conn.execute("INSERT INTO workspaces (id, name) VALUES (1, 'W')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO tasks (title, status, workspace_id) VALUES ('a', 'in_progress', 1)",
            [],
        )
        .unwrap();
        assert!(
            conn.execute(
                "INSERT INTO tasks (title, status, workspace_id) VALUES ('b', 'blocked', 1)",
                []
            )
            .is_err()
        );
    }

    #[test]
    fn task_priority_defaults_to_medium_and_is_constrained() {
        let mut conn = fresh();
        migrate(&mut conn).unwrap();
        conn.execute("INSERT INTO workspaces (id, name) VALUES (1, 'W')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO tasks (title, workspace_id) VALUES ('a', 1)",
            [],
        )
        .unwrap();
        let p: i64 = conn
            .query_row("SELECT priority FROM tasks", [], |r| r.get(0))
            .unwrap();
        assert_eq!(p, 2);
        assert!(
            conn.execute(
                "INSERT INTO tasks (title, priority, workspace_id) VALUES ('b', 4, 1)",
                []
            )
            .is_err()
        );
    }

    #[test]
    fn a_task_needs_a_workspace_and_goes_with_it() {
        let mut conn = fresh();
        migrate(&mut conn).unwrap();
        assert!(
            conn.execute("INSERT INTO tasks (title) VALUES ('x')", [])
                .is_err()
        );
        conn.execute("INSERT INTO workspaces (id, name) VALUES (1, 'W')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO tasks (title, workspace_id) VALUES ('t', 1)",
            [],
        )
        .unwrap();
        conn.execute("DELETE FROM workspaces WHERE id = 1", [])
            .unwrap();
        let n: i64 = conn
            .query_row("SELECT count(*) FROM tasks", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn migration_0013_moves_what_has_no_workspace_to_general() {
        let mut conn = fresh();
        migrate_to(&mut conn, 12).unwrap();
        conn.execute_batch(
            "INSERT INTO workspaces (id, name) VALUES (1, 'Orbit');
             INSERT INTO tasks (id, title, workspace_id) VALUES (1, 'loose', NULL), (2, 'kept', 1);
             INSERT INTO notes (id, title, kind, workspace_id) VALUES (1, 'loose', 'markdown', NULL);
             INSERT INTO roots (id, path) VALUES (1, '/free'), (2, '/split');
             INSERT INTO workspace_folders (workspace_id, root_id, rel_dir) VALUES (1, 2, 'orbit');
             INSERT INTO files (id, root_id, rel_path, name, workspace_id) VALUES
               (1, 1, 'a.txt', 'a.txt', NULL),
               (2, 2, 'orbit/b.txt', 'b.txt', 1),
               (3, 2, 'c.txt', 'c.txt', NULL);
             INSERT INTO scripts (id, name, runtime, command) VALUES (1, 'ls', 'command', 'ls');",
        )
        .unwrap();
        let uid_before: String = conn
            .query_row("SELECT uid FROM tasks WHERE id = 1", [], |r| r.get(0))
            .unwrap();
        migrate(&mut conn).unwrap();
        let general: i64 = conn
            .query_row(
                "SELECT id FROM workspaces WHERE name = 'General'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let ws = |sql: &str| -> i64 { conn.query_row(sql, [], |r| r.get(0)).unwrap() };
        assert_eq!(ws("SELECT workspace_id FROM tasks WHERE id = 1"), general);
        assert_eq!(ws("SELECT workspace_id FROM tasks WHERE id = 2"), 1);
        assert_eq!(ws("SELECT workspace_id FROM notes WHERE id = 1"), general);
        assert_eq!(ws("SELECT workspace_id FROM files WHERE id = 1"), general);
        assert_eq!(ws("SELECT workspace_id FROM files WHERE id = 2"), 1);
        assert_eq!(ws("SELECT workspace_id FROM files WHERE id = 3"), general);
        assert_eq!(ws("SELECT workspace_id FROM scripts WHERE id = 1"), general);
        assert_eq!(
            ws("SELECT count(*) FROM workspace_folders WHERE rel_dir = ''"),
            2
        );
        // Ids and sync ids are kept, and triggers still work on the new tables.
        let uid_after: String = conn
            .query_row("SELECT uid FROM tasks WHERE id = 1", [], |r| r.get(0))
            .unwrap();
        assert_eq!(uid_before, uid_after);
        conn.execute(
            "INSERT INTO notes (title, kind, workspace_id) VALUES ('n', 'markdown', 1)",
            [],
        )
        .unwrap();
        assert_eq!(ws("SELECT count(*) FROM notes WHERE uid IS NULL"), 0);
    }

    #[test]
    fn migration_0013_makes_no_general_when_nothing_needs_it() {
        let mut conn = fresh();
        migrate(&mut conn).unwrap();
        let n: i64 = conn
            .query_row("SELECT count(*) FROM workspaces", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn migration_0002_keeps_existing_tasks() {
        let mut conn = fresh();
        migrate_to(&mut conn, 1).unwrap();
        conn.execute("INSERT INTO workspaces (id, name) VALUES (1, 'Falcon')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO tasks (id, workspace_id, title, status, priority) VALUES
               (10, 1, 'old default', 'todo', 0),
               (11, 1, 'high', 'done', 3)",
            [],
        )
        .unwrap();

        migrate(&mut conn).unwrap();

        let rows: Vec<(i64, Option<i64>, String, i64)> = conn
            .prepare("SELECT id, workspace_id, status, priority FROM tasks ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            rows,
            vec![
                (10, Some(1), "todo".into(), 2),
                (11, Some(1), "done".into(), 3),
            ]
        );
        let fk_errors: i64 = conn
            .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(fk_errors, 0);
    }

    #[test]
    fn call_runs_off_the_async_thread() {
        let db = Db::open_in_memory().unwrap();
        let v = tauri::async_runtime::block_on(db.call(|c| Ok(schema_version(c)?))).unwrap();
        assert_eq!(v as usize, MIGRATIONS.len());
    }
}
