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
    // Text matches the name or the path, without regard to case.
    assert_eq!(
        f(Filter {
            query: Some("INVOICE".into()),
            ..Default::default()
        }),
        ["Invoice-Dec.pdf", "Invoice-Nov.pdf"]
    );
    // % and _ are plain characters, not wildcards.
    assert!(
        f(Filter {
            query: Some("%".into()),
            ..Default::default()
        })
        .is_empty()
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

    // The last link of a folder can't go: a folder belongs to a workspace.
    let link = linked_folders(&c, falcon).unwrap()[0].id;
    assert_eq!(unlink_folder(&mut c, link).unwrap_err().kind(), "invalid");
    assert!(ids.iter().take(3).all(|&id| ws_of(&c, id) == Some(falcon)));
    assert_eq!(unlink_folder(&mut c, 999).unwrap_err().kind(), "not_found");
}

#[test]
fn unlinking_keeps_files_labelled_by_hand_with_another_workspace() {
    let (mut c, falcon, orbit, ids) = fixture();
    assign_folder(&mut c, 1, "", Some(orbit)).unwrap();
    assign_folder(&mut c, 1, "Ops", Some(falcon)).unwrap();
    let extra = file(&c, 1, "Ops/other.xlsx", 1, 1);
    assign_files(&mut c, &[extra], Some(orbit)).unwrap();
    let link = linked_folders(&c, falcon).unwrap()[0].id;
    unlink_folder(&mut c, link).unwrap();
    // The folder's own files fall back to the link above; the one labelled by hand stays.
    assert_eq!(ws_of(&c, ids[2]), Some(orbit));
    assert_eq!(ws_of(&c, extra), Some(orbit));
}

#[test]
fn folder_assign_none_hands_the_folder_to_the_link_above() {
    let (mut c, falcon, orbit, ids) = fixture();
    assign_folder(&mut c, 1, "", Some(orbit)).unwrap();
    assign_folder(&mut c, 1, "Contracts", Some(falcon)).unwrap();
    assert_eq!(assign_folder(&mut c, 1, "Contracts", None).unwrap(), 1);
    assert_eq!(ws_of(&c, ids[0]), Some(orbit));
    assert!(linked_folders(&c, falcon).unwrap().is_empty());
    // The only link left can't be removed.
    assert_eq!(
        assign_folder(&mut c, 1, "", None).unwrap_err().kind(),
        "invalid"
    );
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
}

#[test]
fn rel_dir_lists_direct_files_and_dirs_counts_folders() {
    let (c, _, _, _) = fixture();
    file(&c, 1, "Finance/2024/a.pdf", 1, 1);
    file(&c, 1, "Finance/b.pdf", 1, 1);
    file(&c, 1, "Finance2/c.pdf", 1, 1);

    let in_dir = |dir: &str| {
        all(
            &c,
            Filter {
                root_id: Some(1),
                rel_dir: Some(dir.into()),
                ..Default::default()
            },
            SortKey::Name,
            false,
        )
    };
    assert_eq!(names(&in_dir("Finance")), ["b.pdf", "Invoice-Nov.pdf"]);
    assert_eq!(names(&in_dir("Finance/2024")), ["a.pdf"]);
    assert!(in_dir("").rows.iter().all(|r| !r.rel_path.contains('/')));

    let d = dirs(&c, &Filter::default()).unwrap();
    let count = |dir: &str| d.iter().find(|x| x.rel_dir == dir).map(|x| x.count);
    assert_eq!(count("Finance"), Some(2));
    assert_eq!(count("Finance/2024"), Some(1));
    assert_eq!(count("Finance2"), Some(1));
}

#[test]
fn forget_drops_only_missing_files_with_their_tags_and_pin() {
    let mut c = conn();
    root(&c, 1, "/r");
    let gone = file(&c, 1, "gone.txt", 1, 1);
    let here = file(&c, 1, "here.txt", 1, 1);
    c.execute(
        "UPDATE files SET missing_since = datetime('now') WHERE id = ?1",
        [gone],
    )
    .unwrap();
    tags::add(&mut c, &[gone, here], "keep").unwrap();
    pins::add(&mut c, gone).unwrap();

    // A file that is still there is left alone, even if asked for.
    assert_eq!(forget(&mut c, &[gone, here]).unwrap(), 1);
    assert!(get_many(&c, &[gone]).unwrap().is_empty());
    assert_eq!(get_many(&c, &[here]).unwrap().len(), 1);
    let tagged: i64 = c
        .query_row("SELECT count(*) FROM file_tags", [], |r| r.get(0))
        .unwrap();
    assert_eq!(tagged, 1);
    assert!(pins::list(&c).unwrap().is_empty());
    // Forgetting again is not an error.
    assert_eq!(forget(&mut c, &[gone]).unwrap(), 0);
}

#[test]
fn forget_missing_can_be_limited_to_one_folder() {
    let c = conn();
    root(&c, 1, "/a");
    root(&c, 2, "/b");
    let a = file(&c, 1, "a.txt", 1, 1);
    let b = file(&c, 2, "b.txt", 1, 1);
    let keep = file(&c, 1, "keep.txt", 1, 1);
    c.execute(
        "UPDATE files SET missing_since = datetime('now') WHERE id IN (?1, ?2)",
        [a, b],
    )
    .unwrap();
    assert_eq!(forget_missing(&c, Some(1)).unwrap(), 1);
    assert_eq!(get_many(&c, &[b, keep]).unwrap().len(), 2);
    assert_eq!(forget_missing(&c, None).unwrap(), 1);
    assert_eq!(get_many(&c, &[keep]).unwrap().len(), 1);
}

#[test]
fn forget_in_dir_takes_the_folder_and_below_but_not_look_alikes_or_present_files() {
    let c = conn();
    root(&c, 1, "/r");
    let a = file(&c, 1, "Old/a.txt", 1, 1);
    let deep = file(&c, 1, "Old/sub/b.txt", 1, 1);
    let still = file(&c, 1, "Old/still.txt", 1, 1);
    let twin = file(&c, 1, "Old2/c.txt", 1, 1);
    let top = file(&c, 1, "top.txt", 1, 1);
    c.execute(
        "UPDATE files SET missing_since = datetime('now') WHERE id IN (?1, ?2, ?3, ?4)",
        [a, deep, twin, top],
    )
    .unwrap();

    let d = dirs(&c, &Filter::default()).unwrap();
    let old = d.iter().find(|x| x.rel_dir == "Old").unwrap();
    assert_eq!((old.count, old.missing), (2, 1));

    assert_eq!(forget_in_dir(&c, 1, "Old/").unwrap(), 2);
    let left: Vec<i64> = get_many(&c, &[a, deep, still, twin, top])
        .unwrap()
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(left.len(), 3);
    assert!(left.contains(&still) && left.contains(&twin) && left.contains(&top));
    assert!(forget_in_dir(&c, 1, "../x").is_err());
}

#[test]
fn forget_matching_follows_the_scope_and_facets_count_missing() {
    let mut c = conn();
    root(&c, 1, "/r");
    let w = ws(&mut c, "W");
    let a = file(&c, 1, "a.txt", 1, 1);
    let b = file(&c, 1, "b.txt", 1, 1);
    let outside = file(&c, 1, "c.txt", 1, 1);
    let here = file(&c, 1, "d.txt", 1, 1);
    assign_files(&mut c, &[a, b, here], Some(w)).unwrap();
    c.execute(
        "UPDATE files SET missing_since = datetime('now') WHERE id IN (?1, ?2, ?3)",
        [a, b, outside],
    )
    .unwrap();

    let scope = Filter {
        workspace_id: Some(w),
        ..Default::default()
    };
    assert_eq!(facets(&c, &scope).unwrap().missing, 2);
    assert_eq!(facets(&c, &Filter::default()).unwrap().missing, 3);

    assert_eq!(forget_matching(&c, &scope).unwrap(), 2);
    assert_eq!(get_many(&c, &[a, b, outside, here]).unwrap().len(), 2);
    assert_eq!(facets(&c, &scope).unwrap().missing, 0);
    // No filter at all: every missing file in every folder.
    assert_eq!(forget_matching(&c, &Filter::default()).unwrap(), 1);
}
