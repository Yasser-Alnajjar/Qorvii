use rusqlite::{Connection, params};

use super::*;
use crate::db::Db;
use crate::files::tags;
use crate::workspaces::{self, NewWorkspace};

fn conn() -> Connection {
    Db::open_in_memory().unwrap().into_connection()
}

fn ws(c: &mut Connection, name: &str) -> i64 {
    workspaces::create(
        c,
        NewWorkspace {
            name: name.into(),
            color: None,
            env: vec![],
        },
    )
    .unwrap()
    .id
}

fn file(c: &Connection, rel_path: &str, ws: Option<i64>) -> i64 {
    let name = rel_path.rsplit('/').next().unwrap();
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    c.execute(
        "INSERT INTO files (root_id, rel_path, name, ext, size, mtime, workspace_id)
         VALUES (1, ?1, ?2, ?3, 1, 1, ?4)",
        params![rel_path, name, ext, ws],
    )
    .unwrap();
    c.last_insert_rowid()
}

/// Falcon (active) and Delta (archived), with files, a script and tasks.
fn fixture() -> (Connection, i64, i64) {
    let mut c = conn();
    let falcon = ws(&mut c, "Falcon Logistics");
    let delta = ws(&mut c, "Delta Clinics");
    workspaces::set_archived(&c, delta, true).unwrap();
    c.execute("INSERT INTO roots (id, path) VALUES (1, '/w')", [])
        .unwrap();
    file(&c, "Contracts/Service-Agreement-2026.pdf", Some(falcon));
    file(&c, "Contracts/2026/falcon-contract-final.pdf", Some(falcon));
    file(&c, "Legal/Merchant-Contract-v3.docx", None);
    file(&c, "Delta/delta-contract.pdf", Some(delta));
    file(&c, "notes/groceries.txt", None);
    c.execute(
        "INSERT INTO scripts (name, runtime, workspace_id) VALUES
           ('Deploy staging', 'python', ?1),
           ('Rotate 100% of keys', 'command', NULL),
           ('Delta backup', 'shell', ?2)",
        params![falcon, delta],
    )
    .unwrap();
    c.execute(
        "INSERT INTO tasks (title, status, workspace_id, due) VALUES
           ('Renew service agreement with legal', 'todo', ?1, '2026-12-20'),
           ('Old contract review', 'done', ?1, NULL),
           ('Close Delta contract', 'todo', ?2, NULL)",
        params![falcon, delta],
    )
    .unwrap();
    (c, falcon, delta)
}

fn file_names(r: &Results) -> Vec<&str> {
    r.files.iter().map(|f| f.name.as_str()).collect()
}

#[test]
fn words_are_prefixes_and_all_must_match() {
    let (c, _, _) = fixture();
    let r = search(&c, "contr", &Scope::default()).unwrap();
    assert_eq!(r.files.len(), 3, "{:?}", file_names(&r));
    // Service-Agreement-2026.pdf matches "contract" through its folder only,
    // so the file with both words in its name comes first.
    let r = search(&c, "contract 2026", &Scope::default()).unwrap();
    assert_eq!(
        file_names(&r),
        vec!["falcon-contract-final.pdf", "Service-Agreement-2026.pdf"]
    );
    // Matches in the path count too.
    let r = search(&c, "legal", &Scope::default()).unwrap();
    assert_eq!(file_names(&r), vec!["Merchant-Contract-v3.docx"]);
}

#[test]
fn names_rank_above_paths() {
    let (c, _, _) = fixture();
    let r = search(&c, "agreement", &Scope::default()).unwrap();
    assert_eq!(file_names(&r)[0], "Service-Agreement-2026.pdf");
    let r = search(&c, "contracts", &Scope::default()).unwrap();
    // Only the folder is called Contracts; both files in it are found.
    assert_eq!(r.files.len(), 2);
}

#[test]
fn archived_workspaces_are_hidden_and_counted() {
    let (c, _, delta) = fixture();
    let r = search(&c, "contract", &Scope::default()).unwrap();
    assert!(!file_names(&r).contains(&"delta-contract.pdf"));
    assert!(r.tasks.iter().all(|t| t.title != "Close Delta contract"));
    // One file and one task in Delta.
    assert_eq!(r.archived_matches, 2);

    let all = search(
        &c,
        "contract",
        &Scope {
            include_archived: true,
            ..Default::default()
        },
    )
    .unwrap();
    assert!(file_names(&all).contains(&"delta-contract.pdf"));
    assert_eq!(all.archived_matches, 0);

    let only_delta = search(
        &c,
        "delta",
        &Scope {
            workspace_id: Some(delta),
            include_archived: true,
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(file_names(&only_delta), vec!["delta-contract.pdf"]);
    assert_eq!(only_delta.scripts.len(), 1);
}

#[test]
fn workspace_and_kind_narrow() {
    let (c, falcon, _) = fixture();
    let r = search(
        &c,
        "contract",
        &Scope {
            workspace_id: Some(falcon),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(r.files.len(), 2);
    // Only Falcon's tasks: "Old contract review" and, by text, the renewal one.
    assert!(r.tasks.iter().all(|t| t.workspace_id == Some(falcon)));

    let r = search(
        &c,
        "contract",
        &Scope {
            kind: Some(Kind::Tasks),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(r.files.is_empty());
    assert_eq!(r.tasks.len(), 1);
    assert_eq!(r.tasks[0].title, "Old contract review");
}

#[test]
fn scripts_and_tasks_match_anywhere_in_the_text() {
    let (c, _, _) = fixture();
    let r = search(&c, "stag", &Scope::default()).unwrap();
    assert_eq!(r.scripts.len(), 1);
    assert_eq!(r.scripts[0].name, "Deploy staging");
    // % and _ are plain characters, not wildcards.
    let r = search(&c, "100%", &Scope::default()).unwrap();
    assert_eq!(r.scripts.len(), 1);
    let r = search(&c, "1_0", &Scope::default()).unwrap();
    assert!(r.scripts.is_empty());
    // Open tasks come before done ones.
    let r = search(&c, "re", &Scope::default()).unwrap();
    assert_eq!(r.tasks[0].title, "Renew service agreement with legal");
}

#[test]
fn notes_match_title_or_text_and_titles_come_first() {
    let (c, falcon, delta) = fixture();
    c.execute(
        "INSERT INTO notes (title, kind, body, workspace_id, updated_at) VALUES
           ('Weekly sync', 'markdown', 'Ask legal about the contract renewal', ?1, '2026-12-19'),
           ('Contract checklist', 'markdown', 'Signatures, dates', ?1, '2026-12-01'),
           ('Delta handover', 'markdown', 'contract notes', ?2, '2026-12-18'),
           ('Groceries', 'markdown', 'milk', ?1, '2026-12-19'),
           ('Flow', 'diagram', '{\"label\":\"contract\"}', ?1, '2026-12-19')",
        params![falcon, delta],
    )
    .unwrap();
    let r = search(&c, "contract", &Scope::default()).unwrap();
    let titles: Vec<&str> = r.notes.iter().map(|n| n.title.as_str()).collect();
    // A title match ranks above a newer text match; the archived one is hidden,
    // and a diagram's JSON is not searched.
    assert_eq!(titles, ["Contract checklist", "Weekly sync"]);
    assert!(r.archived_matches >= 1);

    let only = Scope {
        kind: Some(Kind::Notes),
        ..Scope::default()
    };
    let r = search(&c, "legal renewal", &only).unwrap();
    assert_eq!(r.notes.len(), 1);
    assert!(r.files.is_empty() && r.tasks.is_empty());
}

#[test]
fn odd_input_never_fails() {
    let (c, _, _) = fixture();
    for q in [
        "",
        "   ",
        "\"",
        "-",
        "AND",
        "OR NOT",
        "*",
        "a\"b",
        "(x",
        "NEAR(",
        "^",
        "تقرير",
        "{}",
    ] {
        let r = search(&c, q, &Scope::default());
        assert!(r.is_ok(), "{q:?}: {r:?}");
    }
    assert_eq!(
        search(&c, "", &Scope::default()).unwrap(),
        Results::default()
    );
}

#[test]
fn folders_are_found_by_their_own_name() {
    let (c, _, _) = fixture();
    let r = search(&c, "contracts", &Scope::default()).unwrap();
    let dirs: Vec<&str> = r.folders.iter().map(|f| f.rel_dir.as_str()).collect();
    // Falcon's Contracts folder; its 2026 subfolder only matches by path.
    assert_eq!(dirs, vec!["Contracts"]);
    assert_eq!(r.folders[0].name, "Contracts");
    assert_eq!(r.folders[0].path, "/w/Contracts");

    // Every word in the path, at least one in the folder's own name.
    let r = search(&c, "contracts 2026", &Scope::default()).unwrap();
    let dirs: Vec<&str> = r.folders.iter().map(|f| f.rel_dir.as_str()).collect();
    assert_eq!(dirs, vec!["Contracts/2026"]);

    // The added folder itself, by its name.
    let r = search(&c, "w", &Scope::default()).unwrap();
    assert!(r.folders.iter().any(|f| f.rel_dir.is_empty()));

    // Archived workspaces' files don't bring their folders in.
    let r = search(&c, "delta", &Scope::default()).unwrap();
    assert!(r.folders.is_empty());
    let r = search(
        &c,
        "legal",
        &Scope {
            kind: Some(Kind::Folders),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(r.folders.len(), 1);
    assert!(r.files.is_empty());
}

#[test]
fn tags_are_searched() {
    let (mut c, _, _) = fixture();
    let id = file(&c, "x/scan-0042.png", None);
    tags::add(&mut c, &[id], "Receipts").unwrap();
    let r = search(&c, "receipt", &Scope::default()).unwrap();
    assert_eq!(file_names(&r), vec!["scan-0042.png"]);
}

/// 50,000 files: results in under 50ms. Run with
/// `cargo test --release -- --ignored search_fifty`.
#[test]
#[ignore]
fn search_fifty_thousand_files_fast() {
    let (mut c, falcon, _) = fixture();
    {
        let tx = c.transaction().unwrap();
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO files (root_id, rel_path, name, ext, size, mtime, workspace_id)
                     VALUES (1, ?1, ?2, ?3, 1, ?4, ?5)",
                )
                .unwrap();
            let words = [
                "invoice", "report", "contract", "photo", "notes", "backup", "deploy", "budget",
            ];
            let exts = ["pdf", "png", "xlsx", "py", "zip", "docx", "mp4", "txt"];
            for i in 0..50_000i64 {
                let w = words[(i % 8) as usize];
                let ext = exts[(i * 7 % 8) as usize];
                let name = format!("{w}-{i}-final.{ext}");
                stmt.execute(params![
                    format!("Work/{}/{}/{name}", words[(i / 8 % 8) as usize], i % 300),
                    name,
                    ext,
                    i,
                    (i % 3 == 0).then_some(falcon)
                ])
                .unwrap();
            }
        }
        tx.commit().unwrap();
    }
    for q in [
        "i",
        "inv",
        "invoice",
        "invoice 2026",
        "work",
        "final",
        "contract final",
        "zzz",
        "report 4",
    ] {
        let t = std::time::Instant::now();
        let r = search(&c, q, &Scope::default()).unwrap();
        let ms = t.elapsed().as_millis();
        println!("{q:?}: {} files in {ms}ms", r.files.len());
        assert!(ms < 50, "{q:?} took {ms}ms");
    }
}
