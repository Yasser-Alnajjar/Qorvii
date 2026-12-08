use std::fs;
use std::path::Path;

use super::*;
use crate::indexer::ignore;

struct Fixture {
    db: Db,
    dir: tempfile::TempDir,
    root: Root,
}

impl Fixture {
    fn new() -> Self {
        let db = Db::open_in_memory().unwrap();
        let dir = tempfile::tempdir().unwrap();
        let root = db
            .blocking(|c| roots::add(c, dir.path().to_str().unwrap()))
            .unwrap();
        Self { db, dir, root }
    }

    fn path(&self, rel: &str) -> PathBuf {
        abs_path(&self.root.path_buf(), rel)
    }

    fn write(&self, rel: &str, body: &str) {
        let p = self.path(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, body).unwrap();
    }

    fn scan(&self) -> Stats {
        self.scan_with(&IgnoreList::defaults())
    }

    fn scan_with(&self, ignore: &IgnoreList) -> Stats {
        match full_scan(&self.db, self.root.id, ignore, &mut |_| {}).unwrap() {
            Outcome::Done(s) => s,
            other => panic!("scan: {other:?}"),
        }
    }

    fn changes(&self, rels: &[&str]) -> Stats {
        let paths: Vec<PathBuf> = rels.iter().map(|r| self.path(r)).collect();
        match apply_changes(&self.db, self.root.id, &paths, &IgnoreList::defaults()).unwrap() {
            Outcome::Done(s) => s,
            other => panic!("changes: {other:?}"),
        }
    }

    /// (id, rel_path, missing) for every row, by path.
    fn rows(&self) -> Vec<(i64, String, bool)> {
        self.db
            .blocking(|c| {
                Ok(c.prepare(
                    "SELECT id, rel_path, missing_since IS NOT NULL FROM files ORDER BY rel_path",
                )?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<Vec<_>, _>>()?)
            })
            .unwrap()
    }

    fn id_of(&self, rel: &str) -> i64 {
        self.rows()
            .into_iter()
            .find(|(_, p, _)| p == rel)
            .unwrap_or_else(|| panic!("{rel} not indexed: {:?}", self.rows()))
            .0
    }

    fn fts(&self, q: &str) -> Vec<String> {
        self.db
            .blocking(|c| {
                Ok(c.prepare(
                    "SELECT f.rel_path FROM files_fts JOIN files f ON f.id = files_fts.rowid
                     WHERE files_fts MATCH ?1 ORDER BY f.rel_path",
                )?
                .query_map([q], |r| r.get(0))?
                .collect::<Result<Vec<_>, _>>()?)
            })
            .unwrap()
    }
}

#[test]
fn scans_a_temp_folder() {
    let f = Fixture::new();
    f.write("Invoice-March.pdf", "pdf");
    f.write("docs/readme.MD", "# hi");
    f.write("docs/deep/er/notes", "n");
    f.write(".env", "A=1");

    let s = f.scan();
    assert_eq!((s.seen, s.added), (4, 4));
    let rows = f.rows();
    let paths: Vec<&str> = rows.iter().map(|r| r.1.as_str()).collect();
    assert_eq!(
        paths,
        [
            ".env",
            "Invoice-March.pdf",
            "docs/deep/er/notes",
            "docs/readme.MD"
        ]
    );

    let (name, ext, size, hash, key): (String, Option<String>, i64, Option<String>, Option<String>) = f
        .db
        .blocking(|c| {
            Ok(c.query_row(
                "SELECT name, ext, size, quick_hash, file_key FROM files WHERE rel_path = 'docs/readme.MD'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )?)
        })
        .unwrap();
    assert_eq!(
        (name.as_str(), ext.as_deref(), size),
        ("readme.MD", Some("md"), 4)
    );
    assert!(hash.is_some() && key.is_some());

    let root = f.db.blocking(|c| roots::get(c, f.root.id)).unwrap();
    assert_eq!(root.file_count, 4);
    assert!(root.last_scan_at.is_some());

    // A second scan with nothing changed writes nothing.
    let s = f.scan();
    assert_eq!((s.added, s.updated, s.moved, s.missing), (0, 0, 0, 0));
}

#[test]
fn fts_follows_inserts_renames_and_deletes() {
    let f = Fixture::new();
    f.write("contracts/falcon.pdf", "x");
    f.scan();
    assert_eq!(f.fts("falcon"), ["contracts/falcon.pdf"]);

    fs::rename(
        f.path("contracts/falcon.pdf"),
        f.path("contracts/orbit.pdf"),
    )
    .unwrap();
    f.scan();
    assert!(f.fts("falcon").is_empty());
    assert_eq!(f.fts("orbit"), ["contracts/orbit.pdf"]);

    f.db.blocking(|c| roots::remove(c, f.root.id)).unwrap();
    let n: i64 =
        f.db.blocking(|c| Ok(c.query_row("SELECT count(*) FROM files_fts", [], |r| r.get(0))?))
            .unwrap();
    assert_eq!(n, 0);
}

#[test]
fn rename_keeps_the_same_id_on_rescan() {
    let f = Fixture::new();
    f.write("a/report.pdf", "r");
    f.scan();
    let id = f.id_of("a/report.pdf");

    fs::create_dir_all(f.path("b")).unwrap();
    fs::rename(f.path("a/report.pdf"), f.path("b/Report final.pdf")).unwrap();
    let s = f.scan();
    assert_eq!((s.moved, s.added), (1, 0));
    assert_eq!(
        f.rows(),
        vec![(id, "b/Report final.pdf".to_string(), false)]
    );
}

#[test]
fn rename_keeps_the_same_id_through_watcher_changes() {
    let f = Fixture::new();
    f.write("a.txt", "a");
    f.scan();
    let id = f.id_of("a.txt");

    fs::rename(f.path("a.txt"), f.path("b.txt")).unwrap();
    // The watcher may report the paths in either order.
    f.changes(&["a.txt", "b.txt"]);
    assert_eq!(f.rows(), vec![(id, "b.txt".to_string(), false)]);

    fs::rename(f.path("b.txt"), f.path("c.txt")).unwrap();
    f.changes(&["c.txt", "b.txt"]);
    assert_eq!(f.rows(), vec![(id, "c.txt".to_string(), false)]);

    // Only the new path reported, as can happen after coalescing.
    fs::rename(f.path("c.txt"), f.path("d.txt")).unwrap();
    f.changes(&["d.txt"]);
    assert_eq!(f.rows(), vec![(id, "d.txt".to_string(), false)]);
}

#[test]
fn case_only_rename_keeps_the_same_id() {
    let f = Fixture::new();
    f.write("notes.txt", "n");
    f.scan();
    let id = f.id_of("notes.txt");
    fs::rename(f.path("notes.txt"), f.path("Notes.txt")).unwrap();
    f.changes(&["notes.txt", "Notes.txt"]);
    assert_eq!(f.rows(), vec![(id, "Notes.txt".to_string(), false)]);
}

#[test]
fn folder_rename_moves_every_file_inside() {
    let f = Fixture::new();
    f.write("old/one.txt", "1");
    f.write("old/sub/two.txt", "2");
    f.scan();
    let one = f.id_of("old/one.txt");
    let two = f.id_of("old/sub/two.txt");

    fs::rename(f.path("old"), f.path("new")).unwrap();
    let s = f.changes(&["old", "new"]);
    assert_eq!(s.moved, 2);
    assert_eq!(
        f.rows(),
        vec![
            (one, "new/one.txt".to_string(), false),
            (two, "new/sub/two.txt".to_string(), false),
        ]
    );
}

#[test]
fn deleted_file_is_marked_missing_and_comes_back() {
    let f = Fixture::new();
    f.write("keep.txt", "k");
    f.write("gone.txt", "g");
    f.scan();
    let id = f.id_of("gone.txt");
    let body = fs::read(f.path("gone.txt")).unwrap();

    fs::remove_file(f.path("gone.txt")).unwrap();
    let s = f.changes(&["gone.txt"]);
    assert_eq!(s.missing, 1);
    assert!(f.rows().contains(&(id, "gone.txt".to_string(), true)));
    let root = f.db.blocking(|c| roots::get(c, f.root.id)).unwrap();
    assert_eq!((root.file_count, root.missing_count), (1, 1));

    // A full scan agrees and doesn't count it twice.
    assert_eq!(f.scan().missing, 0);

    // Put back (a new inode, same content): the same row returns.
    fs::write(f.path("gone.txt"), body).unwrap();
    f.changes(&["gone.txt"]);
    assert!(f.rows().contains(&(id, "gone.txt".to_string(), false)));
}

#[test]
fn deleted_folder_marks_everything_inside_missing() {
    let f = Fixture::new();
    f.write("dir/a.txt", "a");
    f.write("dir/b/c.txt", "c");
    f.write("dirx.txt", "not under dir");
    f.scan();
    fs::remove_dir_all(f.path("dir")).unwrap();
    assert_eq!(f.changes(&["dir"]).missing, 2);
    assert!(
        f.rows()
            .contains(&(f.id_of("dirx.txt"), "dirx.txt".to_string(), false))
    );
}

#[test]
fn rewritten_file_is_relinked_by_hash() {
    let f = Fixture::new();
    f.write("a/data.csv", "1,2,3");
    f.scan();
    let id = f.id_of("a/data.csv");

    // Copy then delete: a new inode, as a sync tool might leave it.
    fs::create_dir_all(f.path("b")).unwrap();
    fs::copy(f.path("a/data.csv"), f.path("b/data.csv")).unwrap();
    fs::remove_file(f.path("a/data.csv")).unwrap();
    let s = f.scan();
    assert_eq!((s.moved, s.added), (1, 0));
    assert_eq!(f.rows(), vec![(id, "b/data.csv".to_string(), false)]);
}

#[test]
fn modified_file_updates_in_place() {
    let f = Fixture::new();
    f.write("log.txt", "one");
    f.scan();
    let id = f.id_of("log.txt");
    let hash = |f: &Fixture| -> (i64, String) {
        f.db.blocking(|c| {
            Ok(c.query_row("SELECT size, quick_hash FROM files", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?)
        })
        .unwrap()
    };
    let before = hash(&f);
    f.write("log.txt", "one two");
    assert_eq!(f.changes(&["log.txt"]).updated, 1);
    let after = hash(&f);
    assert_eq!(f.id_of("log.txt"), id);
    assert_eq!(after.0, 7);
    assert_ne!(before.1, after.1);
}

#[test]
fn ignored_files_never_enter_the_index() {
    let f = Fixture::new();
    f.write("app/src/main.js", "x");
    f.write("app/node_modules/react/index.js", "x");
    f.write(".git/HEAD", "x");
    f.write(".DS_Store", "x");
    f.write("Thumbs.db", "x");
    f.write("draft.tmp", "x");
    f.write("~$Report.docx", "x");
    f.scan();
    let paths: Vec<String> = f.rows().into_iter().map(|r| r.1).collect();
    assert_eq!(paths, ["app/src/main.js"]);

    // Watcher events for ignored paths don't add them either.
    f.write("app/node_modules/vue/index.js", "x");
    f.write("new.tmp", "x");
    f.changes(&[
        "app/node_modules/vue/index.js",
        "new.tmp",
        "app/node_modules",
    ]);
    let paths: Vec<String> = f.rows().into_iter().map(|r| r.1).collect();
    assert_eq!(paths, ["app/src/main.js"]);
}

#[test]
fn adding_to_the_ignore_list_removes_rows() {
    let f = Fixture::new();
    f.write("build/out.bin", "x");
    f.write("src/lib.rs", "x");
    f.scan();
    assert_eq!(f.rows().len(), 2);

    let list =
        f.db.blocking(|c| ignore::save(c, vec!["build".into()]))
            .unwrap();
    let s = f.scan_with(&list);
    assert_eq!((s.ignored_removed, s.missing), (1, 0));
    let paths: Vec<String> = f.rows().into_iter().map(|r| r.1).collect();
    assert_eq!(paths, ["src/lib.rs"]);
}

#[test]
fn long_missing_files_are_purged() {
    let f = Fixture::new();
    f.write("a.txt", "a");
    f.write("b.txt", "b");
    f.scan();
    fs::remove_file(f.path("a.txt")).unwrap();
    fs::remove_file(f.path("b.txt")).unwrap();
    f.scan();
    f.db.blocking(|c| {
        c.execute(
            "UPDATE files SET missing_since = datetime('now', '-31 days') WHERE rel_path = 'a.txt'",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    assert_eq!(f.scan().purged, 1);
    assert_eq!(
        f.rows(),
        vec![(f.id_of("b.txt"), "b.txt".to_string(), true)]
    );
}

#[test]
fn unreachable_root_goes_offline_and_keeps_its_metadata() {
    let f = Fixture::new();
    f.write("a.txt", "a");
    f.scan();
    let before = f.rows();

    let moved_away = f.dir.path().with_extension("away");
    fs::rename(f.dir.path(), &moved_away).unwrap();
    let out = full_scan(&f.db, f.root.id, &IgnoreList::defaults(), &mut |_| {}).unwrap();
    assert_eq!(out, Outcome::Offline);
    assert_eq!(f.rows(), before);
    assert!(!f.db.blocking(|c| roots::get(c, f.root.id)).unwrap().online);

    fs::rename(&moved_away, f.dir.path()).unwrap();
    f.scan();
    assert!(f.db.blocking(|c| roots::get(c, f.root.id)).unwrap().online);
    assert_eq!(f.rows(), before);
}

#[test]
fn removed_root_stops_a_scan() {
    let f = Fixture::new();
    f.write("a.txt", "a");
    f.db.blocking(|c| roots::remove(c, f.root.id)).unwrap();
    let out = reconcile(
        &f.db,
        &f.root,
        Scope::All,
        &walk(
            &f.root.path_buf(),
            &f.root.path_buf(),
            &IgnoreList::defaults(),
            &mut |_| {},
        ),
        &IgnoreList::defaults(),
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(out, Outcome::Gone);
}

/// Every path, size, mtime and content hash under `dir`, directories included.
fn snapshot(dir: &Path) -> Vec<(String, u64, Option<std::time::SystemTime>, String)> {
    let mut out: Vec<_> = walkdir::WalkDir::new(dir)
        .into_iter()
        .flatten()
        .map(|e| {
            let m = fs::symlink_metadata(e.path()).unwrap();
            let body = if m.is_file() {
                blake3::hash(&fs::read(e.path()).unwrap())
                    .to_hex()
                    .to_string()
            } else {
                String::new()
            };
            (
                e.path().display().to_string(),
                m.len(),
                m.modified().ok(),
                body,
            )
        })
        .collect();
    out.sort();
    out
}

#[test]
fn indexing_never_writes_to_disk() {
    let f = Fixture::new();
    f.write("a/b/c.txt", "c");
    f.write("big.bin", &"x".repeat(300 * 1024));
    f.write("node_modules/x.js", "x");
    let before = snapshot(f.dir.path());

    f.scan();
    fs::rename(f.path("a/b/c.txt"), f.path("a/c.txt")).unwrap();
    let after_rename = snapshot(f.dir.path());
    f.changes(&["a/b/c.txt", "a/c.txt", "a"]);
    f.scan();
    assert_eq!(snapshot(f.dir.path()), after_rename);
    assert_ne!(before, after_rename);
}

#[test]
fn rel_paths_use_forward_slashes() {
    let root = Path::new("/r");
    assert_eq!(
        rel_path_of(root, &root.join("a").join("b.txt")).as_deref(),
        Some("a/b.txt")
    );
    assert_eq!(rel_path_of(root, root).as_deref(), Some(""));
    assert_eq!(rel_path_of(root, Path::new("/other/x")), None);
    assert_eq!(abs_path(root, "a/b.txt"), root.join("a").join("b.txt"));
}

/// The M2 target: about 50,000 files in under a minute.
#[test]
fn ignoring_a_path_removes_that_file_or_folder_only() {
    let f = Fixture::new();
    f.write("Bulk/a.pdf", "a");
    f.write("Bulk/deep/b.pdf", "b");
    f.write("Other/Bulk/c.pdf", "c");
    f.write("keep.txt", "k");
    f.write("drop.txt", "d");
    f.scan();
    let root = f.root.path_buf();
    let list = IgnoreList::new(
        ignore::clean(vec![
            root.join("Bulk").to_string_lossy().into_owned(),
            root.join("drop.txt").to_string_lossy().into_owned(),
        ])
        .unwrap(),
    );
    let s = f.scan_with(&list);
    assert_eq!((s.ignored_removed, s.missing), (3, 0));
    let left: Vec<String> = f.rows().into_iter().map(|r| r.1).collect();
    assert_eq!(left, ["Other/Bulk/c.pdf", "keep.txt"]);

    // A new file in the ignored folder stays out, through the watcher too.
    f.write("Bulk/new.pdf", "n");
    let paths = vec![f.path("Bulk/new.pdf")];
    apply_changes(&f.db, f.root.id, &paths, &list).unwrap();
    assert_eq!(f.rows().len(), 2);
}

/// Run with `cargo test --release -- --ignored scan_50k --nocapture`.
#[test]
#[ignore]
fn scan_50k_files() {
    let f = Fixture::new();
    for d in 0..250 {
        for i in 0..200 {
            f.write(&format!("d{d}/sub/file-{i}.txt"), &format!("{d}-{i}"));
        }
    }
    let t = std::time::Instant::now();
    let s = f.scan();
    let first = t.elapsed();
    let t = std::time::Instant::now();
    f.scan();
    let second = t.elapsed();
    eprintln!("50k files: first scan {first:?}, rescan {second:?}");
    assert_eq!(s.added, 50_000);
    assert!(first.as_secs() < 60);
}
