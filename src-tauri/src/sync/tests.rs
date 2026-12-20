use rusqlite::{Connection, params};

use super::*;
use crate::db::Db;

fn device() -> Connection {
    Db::open_in_memory().unwrap().into_connection()
}

fn ws(c: &Connection, name: &str) -> i64 {
    c.execute(
        "INSERT INTO workspaces (name, color, env_json) VALUES (?1, '#3b82f6', '[{\"key\":\"TOKEN\",\"value\":\"s3cret\"}]')",
        [name],
    )
    .unwrap();
    c.last_insert_rowid()
}

/// A task in `ws`, or in "General" (made if needed) when `None`.
fn task(c: &Connection, title: &str, ws: Option<i64>) -> i64 {
    let ws = ws.unwrap_or_else(|| crate::workspaces::general(c).unwrap());
    c.execute(
        "INSERT INTO tasks (title, workspace_id) VALUES (?1, ?2)",
        params![title, ws],
    )
    .unwrap();
    c.last_insert_rowid()
}

fn note(c: &Connection, title: &str, body: &str) -> i64 {
    let ws = crate::workspaces::general(c).unwrap();
    c.execute(
        "INSERT INTO notes (title, kind, body, workspace_id) VALUES (?1, 'markdown', ?2, ?3)",
        params![title, body, ws],
    )
    .unwrap();
    c.last_insert_rowid()
}

fn titles(c: &Connection) -> Vec<String> {
    c.prepare("SELECT title FROM tasks ORDER BY title")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

/// Makes a change look like it happened at `at`, to order changes in a test.
fn at(c: &Connection, table: &str, id: i64, at: &str) {
    c.execute(
        &format!("UPDATE {table} SET changed_at = ?1 WHERE id = ?2"),
        params![at, id],
    )
    .unwrap();
}

#[test]
fn another_device_gets_workspaces_tasks_and_notes() {
    let dir = tempfile::tempdir().unwrap();
    let (mut a, mut b) = (device(), device());
    let w = ws(&a, "Example Co");
    task(&a, "Send the invoice", Some(w));
    note(&a, "Meeting", "Ask about the contract");

    run(&mut a, dir.path()).unwrap();
    let r = run(&mut b, dir.path()).unwrap();
    assert_eq!(
        (r.devices, r.applied),
        (1, 4),
        "two workspaces, a task and a note"
    );

    let (name, env): (String, String) = b
        .query_row(
            "SELECT name, env_json FROM workspaces WHERE name = 'Example Co'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(name, "Example Co");
    // Env values never leave the device.
    assert_eq!(env, "{}");
    let linked: String = b
        .query_row(
            "SELECT w.name FROM tasks t JOIN workspaces w ON w.id = t.workspace_id",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(linked, "Example Co");
    let body: String = b
        .query_row("SELECT body FROM notes", [], |r| r.get(0))
        .unwrap();
    assert_eq!(body, "Ask about the contract");

    // Nothing new: a second round changes nothing, and the file isn't rewritten.
    assert_eq!(run(&mut a, dir.path()).unwrap().applied, 0);
    let device_a = device_id(&a).unwrap();
    let snap = snapshot(&a, &device_a, &device_name()).unwrap();
    assert!(!write_snapshot(dir.path(), &snap).unwrap());
}

#[test]
fn secrets_are_not_in_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = device();
    ws(&a, "Example Co");
    run(&mut a, dir.path()).unwrap();
    let id = device_id(&a).unwrap();
    let text = std::fs::read_to_string(
        dir.path()
            .join(DIR_NAME)
            .join("devices")
            .join(format!("{id}.json")),
    )
    .unwrap();
    assert!(!text.contains("s3cret"), "{text}");
}

#[test]
fn the_latest_change_wins() {
    let dir = tempfile::tempdir().unwrap();
    let (mut a, mut b) = (device(), device());
    task(&a, "Draft", None);
    run(&mut a, dir.path()).unwrap();
    run(&mut b, dir.path()).unwrap();

    a.execute("UPDATE tasks SET title = 'Edited on A'", [])
        .unwrap();
    at(&a, "tasks", 1, "2030-01-01T10:00:00.000Z");
    b.execute("UPDATE tasks SET title = 'Edited on B'", [])
        .unwrap();
    at(&b, "tasks", 1, "2030-01-01T10:00:05.000Z");

    run(&mut a, dir.path()).unwrap();
    run(&mut b, dir.path()).unwrap();
    run(&mut a, dir.path()).unwrap();
    assert_eq!(titles(&a), ["Edited on B"]);
    assert_eq!(titles(&b), ["Edited on B"]);
}

#[test]
fn a_deletion_reaches_the_other_device_but_not_a_later_edit() {
    let dir = tempfile::tempdir().unwrap();
    let (mut a, mut b) = (device(), device());
    note(&a, "Old note", "x");
    task(&a, "Keep me", None);
    run(&mut a, dir.path()).unwrap();
    run(&mut b, dir.path()).unwrap();

    a.execute("DELETE FROM notes", []).unwrap();
    a.execute("DELETE FROM tasks", []).unwrap();
    a.execute(
        "UPDATE sync_deleted SET deleted_at = '2030-01-01T10:00:00.000Z'",
        [],
    )
    .unwrap();
    // B edited the task after A deleted it: the edit wins and the task comes back.
    b.execute("UPDATE tasks SET title = 'Kept'", []).unwrap();
    let tid: i64 = b
        .query_row("SELECT id FROM tasks", [], |r| r.get(0))
        .unwrap();
    at(&b, "tasks", tid, "2030-01-01T11:00:00.000Z");

    run(&mut a, dir.path()).unwrap();
    run(&mut b, dir.path()).unwrap();
    run(&mut a, dir.path()).unwrap();

    let notes_b: i64 = b
        .query_row("SELECT count(*) FROM notes", [], |r| r.get(0))
        .unwrap();
    assert_eq!(notes_b, 0);
    assert_eq!(titles(&a), ["Kept"]);
    assert_eq!(titles(&b), ["Kept"]);
}

#[test]
fn workspaces_made_apart_with_one_name_become_one() {
    let dir = tempfile::tempdir().unwrap();
    let (mut a, mut b) = (device(), device());
    let wa = ws(&a, "Example Co");
    task(&a, "From A", Some(wa));
    let wb = ws(&b, "example co");
    task(&b, "From B", Some(wb));

    for _ in 0..2 {
        run(&mut a, dir.path()).unwrap();
        run(&mut b, dir.path()).unwrap();
    }
    for c in [&a, &b] {
        let n: i64 = c
            .query_row("SELECT count(*) FROM workspaces", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
        let linked: i64 = c
            .query_row(
                "SELECT count(*) FROM tasks WHERE workspace_id IS NOT NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(linked, 2, "both tasks keep the workspace");
    }
    let uid = |c: &Connection| -> String {
        c.query_row("SELECT uid FROM workspaces", [], |r| r.get(0))
            .unwrap()
    };
    assert_eq!(uid(&a), uid(&b));
}

#[test]
fn a_half_written_file_is_skipped_and_tried_again() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = device();
    let devices = dir.path().join(DIR_NAME).join("devices");
    std::fs::create_dir_all(&devices).unwrap();
    std::fs::write(devices.join("other.json"), "{\"format\":1,\"dev").unwrap();
    let r = run(&mut a, dir.path()).unwrap();
    assert_eq!(r.skipped, ["other.json"]);
}

#[test]
fn edits_here_are_stamped_and_sync_keeps_the_time_it_was_given() {
    let a = device();
    let id = task(&a, "Draft", None);
    at(&a, "tasks", id, "2000-01-01T00:00:00.000Z");
    a.execute("UPDATE tasks SET title = 'Now'", []).unwrap();
    let stamped: String = a
        .query_row("SELECT changed_at FROM tasks", [], |r| r.get(0))
        .unwrap();
    assert!(stamped.as_str() > "2020", "{stamped}");
    // Changing only what doesn't sync leaves the time alone.
    a.execute("UPDATE tasks SET updated_at = datetime('now')", [])
        .unwrap();
    let same: String = a
        .query_row("SELECT changed_at FROM tasks", [], |r| r.get(0))
        .unwrap();
    assert_eq!(same, stamped);
}

#[test]
fn status_answers_with_and_without_a_last_round() {
    let dir = tempfile::tempdir().unwrap();
    let mut a = device();
    let s = status(&a).unwrap();
    assert_eq!(s.folder, None);
    set_folder(&a, Some(dir.path().to_str().unwrap())).unwrap();
    run(&mut a, dir.path()).unwrap();
    if let Ok(mut last) = LAST.lock() {
        *last = Some(Ok(2));
    }
    let s = status(&a).unwrap();
    assert!(s.folder.is_some() && s.last_at.is_some());
    assert_eq!(s.devices, 2);
}
