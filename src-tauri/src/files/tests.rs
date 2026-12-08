use rusqlite::{Connection, params};

use super::assign::{assign_files, assign_folder, link_path, linked_folders, unlink_folder};
use super::*;
use crate::db::Db;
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

fn root(c: &Connection, id: i64, path: &str) {
    c.execute(
        "INSERT INTO roots (id, path) VALUES (?1, ?2)",
        params![id, path],
    )
    .unwrap();
}

/// Inserts a file the way the indexer does and returns its id.
fn file(c: &Connection, root_id: i64, rel_path: &str, size: i64, mtime: i64) -> i64 {
    let name = rel_path.rsplit('/').next().unwrap();
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    c.execute(
        "INSERT INTO files (root_id, rel_path, name, ext, size, mtime) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![root_id, rel_path, name, ext, size, mtime],
    )
    .unwrap();
    c.last_insert_rowid()
}

fn names(page: &Page) -> Vec<&str> {
    page.rows.iter().map(|r| r.name.as_str()).collect()
}

fn all(c: &Connection, filter: Filter, key: SortKey, desc: bool) -> Page {
    query(c, &filter, Sort { key, desc }, 0, PAGE_MAX).unwrap()
}

fn ws_of(c: &Connection, id: i64) -> Option<i64> {
    c.query_row("SELECT workspace_id FROM files WHERE id = ?1", [id], |r| {
        r.get(0)
    })
    .unwrap()
}

/// Falcon (ws 1) and Orbit (ws 2); root 1 at /w with a few files.
fn fixture() -> (Connection, i64, i64, Vec<i64>) {
    let mut c = conn();
    let falcon = ws(&mut c, "Falcon Logistics");
    let orbit = ws(&mut c, "Orbit Payments");
    root(&c, 1, "/w");
    let ids = vec![
        file(
            &c,
            1,
            "Contracts/Service-Agreement-2026.pdf",
            1_200_000,
            300,
        ),
        file(&c, 1, "Finance/Invoice-Nov.pdf", 214_000, 500),
        file(&c, 1, "Ops/Fleet-Routes.xlsx", 3_400_000, 600),
        file(&c, 1, "Images/floor-plan.png", 2_100_000, 100),
        file(&c, 1, "deploy.py", 900, 400),
    ];
    (c, falcon, orbit, ids)
}

#[test]
fn category_column_follows_name_and_ext() {
    let (c, ..) = fixture();
    let cats: Vec<(String, String)> = c
        .prepare("SELECT name, category FROM files ORDER BY id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    let cats: Vec<&str> = cats.iter().map(|(_, c)| c.as_str()).collect();
    assert_eq!(
        cats,
        ["contracts", "finance", "documents", "images", "code"]
    );
    // A rename re-computes it.
    c.execute(
        "UPDATE files SET name = 'notes.md', ext = 'md' WHERE name = 'deploy.py'",
        [],
    )
    .unwrap();
    let cat: String = c
        .query_row(
            "SELECT category FROM files WHERE name = 'notes.md'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(cat, "documents");
}

#[test]
fn query_sorts_and_pages() {
    let (c, ..) = fixture();
    let by_mod = all(&c, Filter::default(), SortKey::Modified, true);
    assert_eq!(by_mod.total, 5);
    assert_eq!(
        names(&by_mod),
        [
            "Fleet-Routes.xlsx",
            "Invoice-Nov.pdf",
            "deploy.py",
            "Service-Agreement-2026.pdf",
            "floor-plan.png"
        ]
    );
    let by_name = all(&c, Filter::default(), SortKey::Name, false);
    assert_eq!(names(&by_name)[0], "deploy.py");
    let by_size = all(&c, Filter::default(), SortKey::Size, true);
    assert_eq!(names(&by_size)[0], "Fleet-Routes.xlsx");
    let by_loc = all(&c, Filter::default(), SortKey::Location, false);
    assert_eq!(names(&by_loc)[0], "Service-Agreement-2026.pdf");

    let sort = Sort {
        key: SortKey::Modified,
        desc: true,
    };
    let p2 = query(&c, &Filter::default(), sort, 2, 2).unwrap();
    assert_eq!(p2.total, 5);
    assert_eq!(names(&p2), ["deploy.py", "Service-Agreement-2026.pdf"]);
    let past = query(&c, &Filter::default(), sort, 10, 2).unwrap();
    assert_eq!((past.total, past.rows.len()), (5, 0));

    for (offset, limit) in [(-1, 10), (0, 0), (0, PAGE_MAX + 1)] {
        let err = query(&c, &Filter::default(), sort, offset, limit).unwrap_err();
        assert_eq!(err.kind(), "invalid");
    }
}

#[test]
fn rows_carry_paths_and_labels() {
    let (mut c, falcon, _, ids) = fixture();
    assign_files(&mut c, &ids[..1], Some(falcon)).unwrap();
    tags::add(&mut c, &ids[..1], "signed").unwrap();
    tags::add(&mut c, &ids[..1], "contract").unwrap();
    pins::add(&mut c, ids[0]).unwrap();
    let row = get(&c, ids[0]).unwrap();
    let sep = std::path::MAIN_SEPARATOR;
    assert_eq!(
        row.path,
        format!("/w{sep}Contracts{sep}Service-Agreement-2026.pdf")
    );
    assert_eq!(row.location, format!("/w{sep}Contracts"));
    assert_eq!(row.workspace_id, Some(falcon));
    assert_eq!(row.tags, ["contract", "signed"]);
    assert!(row.pinned);
    assert_eq!(row.category, Category::Contracts);
    assert!(row.online && row.missing_since.is_none());

    // A file right in the root is located at the root.
    let row = get(&c, ids[4]).unwrap();
    assert_eq!(row.location, "/w");
}

#[test]
fn filters_narrow_the_list() {
    let (mut c, falcon, orbit, ids) = fixture();
    root(&c, 2, "/d");
    let other = file(&c, 2, "Invoice-Dec.pdf", 10, 700);
    assign_files(&mut c, &ids[..3], Some(falcon)).unwrap();
    assign_files(&mut c, &[other], Some(orbit)).unwrap();
    tags::add(&mut c, &[ids[1], ids[2]], "Q4").unwrap();
    pins::add(&mut c, ids[2]).unwrap();

    let f = |filter: Filter| {
        let mut n: Vec<String> = all(&c, filter, SortKey::Name, false)
            .rows
            .into_iter()
            .map(|r| r.name)
            .collect();
        n.sort();
        n
    };
    assert_eq!(
        f(Filter {
            workspace_id: Some(falcon),
            ..Default::default()
        })
        .len(),
        3
    );
    assert_eq!(
        f(Filter {
            root_id: Some(2),
            ..Default::default()
        }),
        ["Invoice-Dec.pdf"]
    );
    assert_eq!(
        f(Filter {
            category: Some(Category::Finance),
            ..Default::default()
        }),
        ["Invoice-Dec.pdf", "Invoice-Nov.pdf"]
    );
    assert_eq!(
        f(Filter {
            workspace_id: Some(falcon),
            category: Some(Category::Finance),
            ..Default::default()
        }),
        ["Invoice-Nov.pdf"]
    );
    // Tags match without regard to case.
    assert_eq!(
        f(Filter {
            tag: Some("q4".into()),
            ..Default::default()
        }),
        ["Fleet-Routes.xlsx", "Invoice-Nov.pdf"]
    );
    assert_eq!(
        f(Filter {
            pinned: true,
            ..Default::default()
        }),
        ["Fleet-Routes.xlsx"]
    );
}

#[test]
fn missing_files_sink_and_can_be_hidden() {
    let (c, _, _, ids) = fixture();
    // The newest file goes missing.
    c.execute(
        "UPDATE files SET missing_since = datetime('now') WHERE id = ?1",
        [ids[2]],
    )
    .unwrap();
    let page = all(&c, Filter::default(), SortKey::Modified, true);
    assert_eq!(names(&page).last(), Some(&"Fleet-Routes.xlsx"));
    assert!(page.rows.last().unwrap().missing_since.is_some());
    let asc = all(&c, Filter::default(), SortKey::Modified, false);
    assert_eq!(names(&asc).last(), Some(&"Fleet-Routes.xlsx"));

    let hidden = all(
        &c,
        Filter {
            hide_missing: true,
            ..Default::default()
        },
        SortKey::Modified,
        true,
    );
    assert_eq!(hidden.total, 4);
}

#[test]
fn facets_count_every_category_of_the_scope() {
    let (mut c, falcon, _, ids) = fixture();
    file(&c, 1, "Finance/receipt.pdf", 1, 1);
    assign_files(&mut c, &ids[..2], Some(falcon)).unwrap();

    let all = facets(&c, &Filter::default()).unwrap();
    assert_eq!(all.total, 6);
    let pairs: Vec<(Category, i64)> = all
        .categories
        .iter()
        .map(|c| (c.category, c.count))
        .collect();
    assert_eq!(
        pairs,
        [
            (Category::Contracts, 1),
            (Category::Finance, 2),
            (Category::Documents, 1),
            (Category::Images, 1),
            (Category::Code, 1),
        ]
    );
    // The category filter itself is ignored, so the chips don't vanish.
    let scoped = facets(
        &c,
        &Filter {
            workspace_id: Some(falcon),
            category: Some(Category::Images),
            ..Default::default()
        },
    )
    .unwrap();
    assert_eq!(scoped.total, 2);
}

#[test]
fn assign_files_sets_and_clears() {
    let (mut c, falcon, _, ids) = fixture();
    assert_eq!(
        assign_files(&mut c, &[ids[0], ids[1], ids[0]], Some(falcon)).unwrap(),
        2
    );
    assert_eq!(assign_files(&mut c, &ids[..2], Some(falcon)).unwrap(), 0);
    assert_eq!(ws_of(&c, ids[0]), Some(falcon));
    assert_eq!(assign_files(&mut c, &ids[..1], None).unwrap(), 1);
    assert_eq!(ws_of(&c, ids[0]), None);

    assert_eq!(
        assign_files(&mut c, &ids[..1], Some(99))
            .unwrap_err()
            .kind(),
        "not_found"
    );
    assert_eq!(
        assign_files(&mut c, &[12345], Some(falcon))
            .unwrap_err()
            .kind(),
        "not_found"
    );
    // A failed call changes nothing.
    assert_eq!(
        assign_files(&mut c, &[ids[2], 12345], Some(falcon))
            .unwrap_err()
            .kind(),
        "not_found"
    );
    assert_eq!(ws_of(&c, ids[2]), None);
}

#[test]
fn linking_a_folder_labels_its_files_now_and_later() {
    let (mut c, falcon, orbit, ids) = fixture();
    // "Finance2" must not count as inside "Finance".
    let lookalike = file(&c, 1, "Finance2/x.pdf", 1, 1);
    assert_eq!(
        assign_folder(&mut c, 1, "/Finance/", Some(falcon)).unwrap(),
        1
    );
    assert_eq!(ws_of(&c, ids[1]), Some(falcon));
    assert_eq!(ws_of(&c, lookalike), None);
    assert_eq!(ws_of(&c, ids[0]), None);

    // New files there join, deep ones too.
    let new = file(&c, 1, "Finance/2026/Invoice-Dec.pdf", 1, 1);
    assert_eq!(ws_of(&c, new), Some(falcon));
    // A file moved in without a workspace joins; one with a workspace keeps it.
    c.execute(
        "UPDATE files SET rel_path = 'Finance/deploy.py' WHERE id = ?1",
        [ids[4]],
    )
    .unwrap();
    assert_eq!(ws_of(&c, ids[4]), Some(falcon));
    assign_files(&mut c, &[ids[3]], Some(orbit)).unwrap();
    c.execute(
        "UPDATE files SET rel_path = 'Finance/floor-plan.png' WHERE id = ?1",
        [ids[3]],
    )
    .unwrap();
    assert_eq!(ws_of(&c, ids[3]), Some(orbit));

    let links = linked_folders(&c, falcon).unwrap();
    assert_eq!(links.len(), 1);
    assert_eq!(links[0].rel_dir, "Finance");
    assert_eq!(links[0].file_count, 3);
    assert_eq!(workspaces::get(&c, falcon).unwrap().folder_count, 1);
}

#[test]
fn deeper_links_win() {
    let (mut c, falcon, orbit, ids) = fixture();
    assign_folder(&mut c, 1, "Finance", Some(orbit)).unwrap();
    // Linking the whole root leaves the Orbit folder alone.
    assign_folder(&mut c, 1, "", Some(falcon)).unwrap();
    assert_eq!(ws_of(&c, ids[1]), Some(orbit));
    assert_eq!(ws_of(&c, ids[0]), Some(falcon));
    let new_root_file = file(&c, 1, "new.txt", 1, 1);
    let new_finance_file = file(&c, 1, "Finance/new.pdf", 1, 1);
    assert_eq!(ws_of(&c, new_root_file), Some(falcon));
    assert_eq!(ws_of(&c, new_finance_file), Some(orbit));

    // Unlinking Finance hands its files to the link above it.
    let link = linked_folders(&c, orbit).unwrap()[0].id;
    assert_eq!(unlink_folder(&mut c, link).unwrap(), 2);
    assert_eq!(ws_of(&c, ids[1]), Some(falcon));
    assert_eq!(ws_of(&c, new_finance_file), Some(falcon));

    // Unlinking the root clears them all.
    let link = linked_folders(&c, falcon).unwrap()[0].id;
    unlink_folder(&mut c, link).unwrap();
    assert!(ids.iter().all(|&id| ws_of(&c, id).is_none()));
    assert_eq!(unlink_folder(&mut c, link).unwrap_err().kind(), "not_found");
}

#[test]
fn unlinking_keeps_files_labelled_by_hand_with_another_workspace() {
    let (mut c, falcon, orbit, ids) = fixture();
    assign_folder(&mut c, 1, "Ops", Some(falcon)).unwrap();
    let extra = file(&c, 1, "Ops/other.xlsx", 1, 1);
    assign_files(&mut c, &[extra], Some(orbit)).unwrap();
    let link = linked_folders(&c, falcon).unwrap()[0].id;
    unlink_folder(&mut c, link).unwrap();
    assert_eq!(ws_of(&c, ids[2]), None);
    assert_eq!(ws_of(&c, extra), Some(orbit));
}

#[test]
fn folder_assign_none_clears_the_folder() {
    let (mut c, falcon, _, ids) = fixture();
    assign_folder(&mut c, 1, "Contracts", Some(falcon)).unwrap();
    assert_eq!(assign_folder(&mut c, 1, "Contracts", None).unwrap(), 1);
    assert_eq!(ws_of(&c, ids[0]), None);
    assert!(linked_folders(&c, falcon).unwrap().is_empty());
    assert_eq!(
        assign_folder(&mut c, 1, "../x", Some(falcon))
            .unwrap_err()
            .kind(),
        "invalid"
    );
    assert_eq!(
        assign_folder(&mut c, 9, "", Some(falcon))
            .unwrap_err()
            .kind(),
        "not_found"
    );
}

#[test]
fn link_path_uses_the_containing_root_or_adds_one() {
    let mut c = conn();
    let falcon = ws(&mut c, "Falcon");
    let dir = tempfile::tempdir().unwrap();
    let inside = dir.path().join("Clients").join("Falcon");
    std::fs::create_dir_all(&inside).unwrap();
    let other = tempfile::tempdir().unwrap();

    let r = crate::indexer::roots::add(&mut c, dir.path().to_str().unwrap()).unwrap();
    let (link, added) = link_path(&mut c, falcon, inside.to_str().unwrap()).unwrap();
    assert_eq!(added, None);
    assert_eq!(
        (link.root_id, link.rel_dir.as_str()),
        (r.id, "Clients/Falcon")
    );

    let (link, added) = link_path(&mut c, falcon, other.path().to_str().unwrap()).unwrap();
    assert_eq!(added, Some(link.root_id));
    assert_eq!(link.rel_dir, "");
    assert_eq!(linked_folders(&c, falcon).unwrap().len(), 2);
}

#[test]
fn tags_merge_by_case_and_feed_search() {
    let (mut c, _, _, ids) = fixture();
    assert_eq!(
        tags::add(&mut c, &ids[..2], "  Q4   review ").unwrap(),
        "Q4 review"
    );
    assert_eq!(
        tags::add(&mut c, &ids[2..3], "q4 REVIEW").unwrap(),
        "Q4 review"
    );
    tags::add(&mut c, &ids[..1], "signed").unwrap();
    let list = tags::list(&c).unwrap();
    assert_eq!(
        list.iter()
            .map(|t| (t.name.as_str(), t.count))
            .collect::<Vec<_>>(),
        [("Q4 review", 3), ("signed", 1)]
    );

    let hits: Vec<i64> = c
        .prepare("SELECT rowid FROM files_fts WHERE files_fts MATCH 'tags:signed'")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(hits, [ids[0]]);

    tags::remove(&mut c, &ids[..1], "SIGNED").unwrap();
    assert_eq!(tags::list(&c).unwrap().len(), 1);
    let n: i64 = c
        .query_row("SELECT count(*) FROM tags WHERE name = 'signed'", [], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(n, 0, "an unused tag is removed");
    let fts_tags: String = c
        .query_row(
            "SELECT tags FROM files_fts WHERE rowid = ?1",
            [ids[0]],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(fts_tags, "Q4 review");

    tags::remove(&mut c, &ids, "never-existed").unwrap();
    for bad in ["", "   ", &"x".repeat(tags::TAG_MAX + 1)] {
        assert_eq!(
            tags::add(&mut c, &ids[..1], bad).unwrap_err().kind(),
            "invalid"
        );
    }
}

#[test]
fn pins_keep_their_order_and_go_with_the_file() {
    let (mut c, _, _, ids) = fixture();
    pins::add(&mut c, ids[3]).unwrap();
    pins::add(&mut c, ids[1]).unwrap();
    pins::add(&mut c, ids[3]).unwrap();
    let list: Vec<i64> = pins::list(&c).unwrap().iter().map(|r| r.id).collect();
    assert_eq!(list, [ids[3], ids[1]]);

    pins::remove(&mut c, ids[3]).unwrap();
    pins::remove(&mut c, ids[3]).unwrap();
    c.execute("DELETE FROM files WHERE id = ?1", [ids[1]])
        .unwrap();
    assert!(pins::list(&c).unwrap().is_empty());
    assert_eq!(pins::add(&mut c, 999).unwrap_err().kind(), "not_found");
}

#[test]
fn suggestions_from_name_words_and_rules() {
    let (mut c, falcon, orbit, ids) = fixture();
    root(&c, 2, "/dl");
    let backup = file(&c, 2, "falcon-db-backup.sql", 56, 900);
    let camel = file(&c, 2, "FalconRates.csv", 1, 800);
    let not_a_word = file(&c, 2, "falconry.txt", 1, 1);
    let ruled = file(&c, 2, "routes-export.csv", 1, 700);
    let by_path = file(&c, 2, "Falcon Docs/spec.docx", 1, 600);
    c.execute(
        "INSERT INTO rules (pattern, workspace_id) VALUES ('ROUTES-*.csv', ?1), ('*docs/*', ?1)",
        [falcon],
    )
    .unwrap();

    let got: Vec<i64> = suggest::list(&c, falcon, None)
        .unwrap()
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(got, [backup, camel, ruled, by_path]);
    assert!(!got.contains(&not_a_word));
    assert!(!got.contains(&ids[0]));

    let only_code: Vec<i64> = suggest::list(&c, falcon, Some(Category::Code))
        .unwrap()
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(only_code, [backup]);

    // Rejected and assigned files stop being suggested.
    suggest::dismiss(&c, backup, falcon).unwrap();
    assign_files(&mut c, &[camel], Some(orbit)).unwrap();
    let got: Vec<i64> = suggest::list(&c, falcon, None)
        .unwrap()
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(got, [ruled, by_path]);
    // A rejection for Falcon doesn't hide the file from Orbit's rules.
    c.execute(
        "INSERT INTO rules (pattern, workspace_id) VALUES ('*.sql', ?1)",
        [orbit],
    )
    .unwrap();
    let got: Vec<i64> = suggest::list(&c, orbit, None)
        .unwrap()
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(got, [backup]);
}

#[test]
fn short_workspace_names_suggest_nothing_by_themselves() {
    let mut c = conn();
    let ws = ws(&mut c, "A B");
    root(&c, 1, "/w");
    file(&c, 1, "a.txt", 1, 1);
    assert!(suggest::list(&c, ws, None).unwrap().is_empty());
}

#[test]
fn existing_path_refuses_missing_and_offline_files() {
    let mut c = conn();
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("a.txt"), "x").unwrap();
    let r = crate::indexer::roots::add(&mut c, dir.path().to_str().unwrap()).unwrap();
    let a = file(&c, r.id, "a.txt", 1, 1);
    let gone = file(&c, r.id, "gone.txt", 1, 1);
    assert!(existing_path(&c, a).unwrap().ends_with("a.txt"));
    assert_eq!(existing_path(&c, gone).unwrap_err().kind(), "not_found");
    crate::indexer::roots::set_online(&c, r.id, false).unwrap();
    assert_eq!(existing_path(&c, a).unwrap_err().kind(), "not_found");
    assert_eq!(existing_path(&c, 999).unwrap_err().kind(), "not_found");
}

/// 50,000 files: pages from anywhere in the list stay fast. Run with
/// `cargo test --release -- --ignored fifty_thousand`.
#[test]
#[ignore]
fn fifty_thousand_files_page_fast() {
    let (mut c, falcon, _, _) = fixture();
    {
        let tx = c.transaction().unwrap();
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO files (root_id, rel_path, name, ext, size, mtime, workspace_id)
                     VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .unwrap();
            let exts = ["pdf", "png", "xlsx", "py", "zip", "docx", "mp4", "txt"];
            for i in 0..50_000i64 {
                let ext = exts[(i % 8) as usize];
                let name = format!("file-{i}.{ext}");
                let ws = (i % 3 == 0).then_some(falcon);
                stmt.execute(params![
                    format!("d{}/{name}", i % 200),
                    name,
                    ext,
                    i * 37 % 100_000,
                    (i * 7919) % 1_000_000,
                    ws
                ])
                .unwrap();
            }
        }
        tx.commit().unwrap();
    }
    let ids: Vec<i64> = (100..600).collect();
    tags::add(&mut c, &ids, "batch").unwrap();

    let cases = [
        (Filter::default(), SortKey::Modified),
        (Filter::default(), SortKey::Name),
        (
            Filter {
                workspace_id: Some(falcon),
                ..Default::default()
            },
            SortKey::Size,
        ),
        (
            Filter {
                category: Some(Category::Images),
                ..Default::default()
            },
            SortKey::Location,
        ),
        (
            Filter {
                tag: Some("batch".into()),
                ..Default::default()
            },
            SortKey::Modified,
        ),
    ];
    for (filter, key) in cases {
        for offset in [0, 24_000, 49_800] {
            let t = std::time::Instant::now();
            let page = query(&c, &filter, Sort { key, desc: true }, offset, 200).unwrap();
            let ms = t.elapsed().as_millis();
            println!(
                "{key:?} {filter:?} @{offset}: {} of {} in {ms}ms",
                page.rows.len(),
                page.total
            );
            assert!(ms < 100, "{key:?} page at {offset} took {ms}ms");
        }
        let t = std::time::Instant::now();
        facets(&c, &filter).unwrap();
        assert!(t.elapsed().as_millis() < 150);
    }
    let t = std::time::Instant::now();
    suggest::list(&c, falcon, None).unwrap();
    println!("suggestions in {}ms", t.elapsed().as_millis());
    assert!(t.elapsed().as_millis() < 300);
}
