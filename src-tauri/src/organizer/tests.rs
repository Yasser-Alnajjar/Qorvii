use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::time::{Duration, SystemTime};

use super::rules::{self, glob};
use super::*;
use crate::db::Db;
use crate::files::assign;
use crate::indexer::ignore::IgnoreList;
use crate::indexer::roots::{self, Mode};
use crate::indexer::scan;
use crate::workspaces::{self, NewWorkspace};

// ------------------------------------------------------------- pure parts

#[test]
fn templates_are_checked() {
    assert_eq!(
        Template::parse(DEFAULT_TEMPLATE).unwrap().text(),
        DEFAULT_TEMPLATE
    );
    assert_eq!(
        Template::parse(" /{workspace}//Docs/{name}/ ")
            .unwrap()
            .text(),
        "{workspace}/Docs/{name}"
    );
    for bad in [
        "",
        "{workspace}/{category}",
        "{name}/{year}",
        "{workspace}/{month}/{name}",
        "{workspace/{name}",
        "a}/{name}",
        "../{name}",
        "{name}/{name}",
    ] {
        assert!(Template::parse(bad).is_err(), "{bad:?} should be refused");
    }
    assert!(Template::parse("{year}-{category}/{name}").is_ok());
}

#[test]
fn names_years_and_numbers() {
    assert_eq!(
        tidy_name("falcon contract  final.pdf"),
        "falcon-contract-final.pdf"
    );
    assert_eq!(tidy_name("  a b .txt"), "a-b.txt");
    assert_eq!(tidy_name("notes (1).txt"), "notes (1).txt");
    assert_eq!(tidy_name("my notes  (12).txt"), "my-notes (12).txt");
    assert_eq!(tidy_name("what?.pdf"), "what.pdf");
    assert_eq!(numbered("report.pdf", 2), "report (2).pdf");
    assert_eq!(numbered("notes (1).txt", 2), "notes (2).txt");
    assert_eq!(numbered("Makefile", 3), "Makefile (3)");
    assert_eq!(numbered(".env", 2), ".env (2)");
    assert_eq!(numbered("a (x).txt", 2), "a (x) (2).txt");
    assert_eq!(year_of(0), 1970);
    assert_eq!(year_of(1_798_675_200_000), 2026); // 2026-12-31
    assert_eq!(year_of(1_798_761_600_000), 2027); // 2027-01-01
    assert_eq!(year_of(951_782_400_000), 2000); // 2000-02-29
    assert_eq!(year_of(-1), 1969);
}

#[test]
fn globs() {
    assert!(glob("*invoice*", "Invoice-March.pdf"));
    assert!(glob("*.CSV", "orbit-settlement.csv"));
    assert!(glob("IMG_????.png", "img_2231.png"));
    assert!(!glob("IMG_????.png", "img_22311.png"));
    assert!(glob("*", ""));
    assert!(glob("a*b*c", "aXbYbZc"));
    assert!(!glob("a*b*c", "aXbYbZ"));
    assert!(glob("عقد*", "عقد إيجار.pdf"));
}

const JAN_2026: i64 = 1_767_225_600_000;

fn pf(id: i64, rel: &str, ws: Option<i64>) -> PlanFile {
    let name = rel.rsplit('/').next().unwrap().to_string();
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    PlanFile {
        id,
        root_id: 1,
        rel_path: rel.into(),
        category: crate::files::category::category_of(ext.as_deref(), &name),
        name,
        mtime: Some(JAN_2026 + 86_400_000 * 40),
        size: 10,
        quick_hash: None,
        workspace_id: ws,
    }
}

fn ws(id: i64, name: &str, folder: Option<&str>) -> (i64, PlanWorkspace) {
    let mut folders = HashMap::new();
    if let Some(f) = folder {
        folders.insert(1, f.to_string());
    }
    (
        id,
        PlanWorkspace {
            name: name.into(),
            template: None,
            folders,
        },
    )
}

fn taken_of(files: &[PlanFile], extra: &[&str]) -> HashMap<i64, HashSet<String>> {
    let mut set: HashSet<String> = files.iter().map(|f| path_key(&f.rel_path)).collect();
    set.extend(extra.iter().map(|p| path_key(p)));
    HashMap::from([(1, set)])
}

fn targets(p: &Plan) -> BTreeMap<String, String> {
    p.items
        .iter()
        .map(|i| (i.from.clone(), i.to.clone()))
        .collect()
}

#[test]
fn plan_follows_the_template() {
    let files = vec![
        pf(1, "Invoice-Nov-2026.pdf", Some(1)),
        pf(2, "falcon contract final.pdf", Some(1)),
        pf(3, "IMG_2231.png", Some(1)),
        pf(4, "orbit-settlement.csv", Some(2)),
        pf(5, "loose.txt", None),
        pf(6, "Falcon/Images/2026/done.png", Some(1)),
    ];
    let workspaces: HashMap<_, _> = [
        ws(1, "Falcon Logistics", Some("Falcon")),
        ws(2, "Orbit: Payments", None),
    ]
    .into_iter()
    .collect();
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let p = plan(&files, &t, &workspaces, &[], &taken_of(&files, &[]));

    let want: BTreeMap<String, String> = [
        ("IMG_2231.png", "Falcon/Images/2026/IMG_2231.png"),
        (
            "Invoice-Nov-2026.pdf",
            "Falcon/Finance/2026/Invoice-Nov-2026.pdf",
        ),
        (
            "falcon contract final.pdf",
            "Falcon/Contracts/2026/falcon-contract-final.pdf",
        ),
        (
            "orbit-settlement.csv",
            "Orbit Payments/Documents/2026/orbit-settlement.csv",
        ),
    ]
    .into_iter()
    .map(|(a, b)| (a.to_string(), b.to_string()))
    .collect();
    assert_eq!(targets(&p), want);
    assert_eq!((p.moves, p.renames, p.conflicts), (4, 1, 0));
    assert_eq!(p.unassigned, 1);
    assert_eq!(p.in_place, 1);
    let c = p.items.iter().find(|i| i.file_id == 2).unwrap();
    assert_eq!(c.change, Change::MoveRename);
}

#[test]
fn taken_names_get_numbers_never_overwrite() {
    let files = vec![
        pf(1, "report.pdf", Some(1)),
        pf(2, "a/report.pdf", Some(1)),
        pf(3, "b/REPORT.pdf", Some(1)),
        pf(4, "notes (1).txt", Some(1)),
    ];
    let workspaces: HashMap<_, _> = [ws(1, "W", Some("W"))].into_iter().collect();
    let t = Template::parse("{workspace}/{name}").unwrap();
    // Something already sits at W/report.pdf and W/notes (1).txt.
    let p = plan(
        &files,
        &t,
        &workspaces,
        &[],
        &taken_of(&files, &["W/report.pdf", "w/notes (1).txt"]),
    );
    let got = targets(&p);
    assert_eq!(got["a/report.pdf"], "W/report (2).pdf");
    assert_eq!(got["b/REPORT.pdf"], "W/REPORT (3).pdf");
    assert_eq!(got["report.pdf"], "W/report (4).pdf");
    assert_eq!(got["notes (1).txt"], "W/notes (2).txt");
    assert_eq!(p.conflicts, 4);
    // Every target is different, ignoring case.
    let unique: HashSet<_> = p.items.iter().map(|i| path_key(&i.to)).collect();
    assert_eq!(unique.len(), p.items.len());
}

#[test]
fn a_file_is_not_in_its_own_way() {
    let files = vec![pf(1, "W/Readme.md", Some(1))];
    let workspaces: HashMap<_, _> = [ws(1, "W", Some("W"))].into_iter().collect();
    let t = Template::parse("{workspace}/{name}").unwrap();
    let p = plan(&files, &t, &workspaces, &[], &taken_of(&files, &[]));
    assert!(p.items.is_empty());
    assert_eq!(p.in_place, 1);
}

#[test]
fn rules_give_workspace_and_category() {
    let files = vec![
        pf(1, "orbit-settlement.csv", None),
        pf(2, "rates.xlsx", Some(1)),
        pf(3, "random.txt", None),
    ];
    let workspaces: HashMap<_, _> = [ws(1, "Falcon", None), ws(2, "Orbit", None)]
        .into_iter()
        .collect();
    let rules = vec![
        Rule {
            id: 1,
            pattern: "orbit*".into(),
            workspace_id: Some(2),
            category: Some(Category::Finance),
            priority: 5,
            template_id: None,
            template: None,
        },
        Rule {
            id: 2,
            pattern: "*.xlsx".into(),
            workspace_id: Some(2),
            category: Some(Category::Finance),
            priority: 1,
            template_id: None,
            template: None,
        },
        Rule {
            id: 3,
            pattern: "*".into(),
            workspace_id: None,
            category: Some(Category::Other),
            priority: 0,
            template_id: None,
            template: None,
        },
    ];
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let p = plan(&files, &t, &workspaces, &rules, &taken_of(&files, &[]));
    let got = targets(&p);
    assert_eq!(
        got["orbit-settlement.csv"],
        "Orbit/Finance/2026/orbit-settlement.csv"
    );
    // A file's own workspace wins over a rule's; the rule's category still applies.
    assert_eq!(got["rates.xlsx"], "Falcon/Finance/2026/rates.xlsx");
    assert!(!got.contains_key("random.txt"));
    assert!(p.items.iter().find(|i| i.file_id == 1).unwrap().by_rule);
    assert!(!p.items.iter().find(|i| i.file_id == 2).unwrap().by_rule);
}

#[test]
fn workspace_templates_and_undated_files() {
    let mut f = pf(1, "x.pdf", Some(1));
    f.mtime = None;
    let mut w = ws(1, "W", None);
    w.1.template = Some(Template::parse("Clients/{workspace}/{year}/{name}").unwrap());
    let workspaces: HashMap<_, _> = [w].into_iter().collect();
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let p = plan(&[f], &t, &workspaces, &[], &HashMap::new());
    assert_eq!(p.items[0].to, "Clients/W/Undated/x.pdf");
}

// ------------------------------------------------------------ on the disk

fn write(dir: &Path, rel: &str, text: &str, mtime: SystemTime) {
    let p = dir.join(rel);
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(&p, text).unwrap();
    std::fs::File::options()
        .write(true)
        .open(&p)
        .unwrap()
        .set_modified(mtime)
        .unwrap();
}

/// Every path under `dir` with its contents (folders as `/`).
fn snapshot(dir: &Path) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for e in walkdir::WalkDir::new(dir).min_depth(1) {
        let e = e.unwrap();
        let rel = e
            .path()
            .strip_prefix(dir)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        let v = if e.file_type().is_dir() {
            "/".to_string()
        } else {
            std::fs::read_to_string(e.path()).unwrap()
        };
        out.insert(rel, v);
    }
    out
}

struct Fixture {
    db: Db,
    dir: tempfile::TempDir,
    root: i64,
    falcon: i64,
    orbit: i64,
}

fn fixture(mode: Mode) -> Fixture {
    let db = Db::open_in_memory().unwrap();
    let dir = tempfile::tempdir().unwrap();
    let t = SystemTime::UNIX_EPOCH + Duration::from_millis(JAN_2026 as u64 + 86_400_000 * 40);
    for (rel, text) in [
        ("Invoice-Nov-2026.pdf", "inv"),
        ("falcon contract final.pdf", "contract"),
        ("report.pdf", "loose report"),
        ("Falcon/report.pdf", "falcon report"),
        ("Falcon/Documents/2026/report.pdf", "already there"),
        ("orbit-settlement.csv", "csv"),
        ("Scripts/deploy.sh", "echo hi"),
        ("notes.txt", "no workspace"),
    ] {
        write(dir.path(), rel, text, t);
    }
    let root = db
        .blocking(|c| roots::add(c, dir.path().to_str().unwrap()))
        .unwrap()
        .id;
    scan::full_scan(&db, root, &IgnoreList::defaults(), &mut |_| {}).unwrap();
    let (falcon, orbit) = db
        .blocking(|c| {
            let mk = |c: &mut rusqlite::Connection, name: &str| {
                workspaces::create(
                    c,
                    NewWorkspace {
                        name: name.into(),
                        color: None,
                        env: vec![],
                    },
                )
                .map(|w| w.id)
            };
            let falcon = mk(c, "Falcon Logistics")?;
            let orbit = mk(c, "Orbit Payments")?;
            assign::assign_folder(c, root, "Falcon", Some(falcon))?;
            let ids: Vec<i64> = c
                .prepare("SELECT id FROM files WHERE rel_path IN ('Invoice-Nov-2026.pdf', 'falcon contract final.pdf', 'report.pdf', 'Scripts/deploy.sh')")?
                .query_map([], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            assign::assign_files(c, &ids, Some(falcon))?;
            crate::scripts::add_folder(c, &format!("{}/Scripts", dir.path().to_str().unwrap()), 1)?;
            rules::create(
                c,
                RuleInput {
                    pattern: "orbit*".into(),
                    workspace_id: Some(orbit),
                    category: Some(Category::Finance),
                    priority: 0,
                    template_id: None,
                },
            )?;
            roots::set_mode(c, root, mode)?;
            Ok((falcon, orbit))
        })
        .unwrap();
    Fixture {
        db,
        dir,
        root,
        falcon,
        orbit,
    }
}

fn make_plan(fx: &Fixture) -> Plan {
    let scope = Scope {
        root_id: Some(fx.root),
        workspace_id: None,
    };
    fx.db.blocking(|c| plan_for(c, scope, None)).unwrap()
}

fn row_of(db: &Db, id: i64) -> (String, String, Option<i64>) {
    db.blocking(|c| {
        Ok(c.query_row(
            "SELECT rel_path, name, workspace_id FROM files WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?)
    })
    .unwrap()
}

#[test]
fn apply_then_undo_puts_everything_back_exactly() {
    let fx = fixture(Mode::Managed);
    let before = snapshot(fx.dir.path());
    let p = make_plan(&fx);

    let got = targets(&p);
    assert_eq!(
        got["Invoice-Nov-2026.pdf"],
        "Falcon/Finance/2026/Invoice-Nov-2026.pdf"
    );
    assert_eq!(
        got["falcon contract final.pdf"],
        "Falcon/Contracts/2026/falcon-contract-final.pdf"
    );
    assert_eq!(
        got["Falcon/report.pdf"],
        "Falcon/Documents/2026/report (2).pdf"
    );
    assert_eq!(got["report.pdf"], "Falcon/Documents/2026/report (3).pdf");
    assert_eq!(
        got["orbit-settlement.csv"],
        "Orbit Payments/Finance/2026/orbit-settlement.csv"
    );
    assert!(
        !got.contains_key("Scripts/deploy.sh"),
        "script folders stay put"
    );
    assert!(!got.contains_key("notes.txt"));
    assert_eq!(p.in_place, 1);

    let t = Template::parse(&p.template).unwrap();
    let report = fx.db.blocking(|c| apply(c, &p.items, &t)).unwrap();
    assert_eq!(report.done, p.items.len(), "{:?}", report.skipped);
    assert_eq!(report.batches.len(), 1);

    // The disk and the database agree with the plan.
    let after = snapshot(fx.dir.path());
    for item in &p.items {
        assert!(!after.contains_key(&item.from), "{} still there", item.from);
        assert!(after.contains_key(&item.to), "{} missing", item.to);
        let (rel, name, _) = row_of(&fx.db, item.file_id);
        assert_eq!(rel, item.to);
        assert_eq!(name, item.to.rsplit('/').next().unwrap());
    }
    assert_eq!(
        after["Falcon/Documents/2026/report (3).pdf"],
        "loose report"
    );
    // The rule's workspace is now the file's.
    let csv = p
        .items
        .iter()
        .find(|i| i.from == "orbit-settlement.csv")
        .unwrap();
    assert_eq!(row_of(&fx.db, csv.file_id).2, Some(fx.orbit));

    // Search sees new names.
    let hits = fx
        .db
        .blocking(|c| {
            Ok(c.query_row(
                "SELECT count(*) FROM files_fts WHERE files_fts MATCH '\"falcon-contract-final\"'",
                [],
                |r| r.get::<_, i64>(0),
            )?)
        })
        .unwrap();
    assert_eq!(hits, 1);

    let bs = fx.db.blocking(|c| batches(c, Some(fx.root))).unwrap();
    assert_eq!(bs[0].moved, p.items.len() as i64);
    assert_eq!(bs[0].status, "applied");

    let u = fx.db.blocking(|c| undo(c, report.batches[0])).unwrap();
    assert!(u.complete, "{:?}", u.skipped);
    assert_eq!(u.restored, p.items.len());
    assert_eq!(snapshot(fx.dir.path()), before);
    for item in &p.items {
        assert_eq!(row_of(&fx.db, item.file_id).0, item.from);
    }
    assert_eq!(row_of(&fx.db, csv.file_id).2, None);
    let b = fx.db.blocking(|c| batches(c, Some(fx.root))).unwrap();
    assert_eq!(b[0].status, "undone");
    assert_eq!(b[0].undone, p.items.len() as i64);

    // A rescan finds nothing new: the rows already match the disk.
    let n: i64 = fx
        .db
        .blocking(|c| Ok(c.query_row("SELECT count(*) FROM files", [], |r| r.get(0))?))
        .unwrap();
    scan::full_scan(&fx.db, fx.root, &IgnoreList::defaults(), &mut |_| {}).unwrap();
    let n2: i64 = fx
        .db
        .blocking(|c| {
            Ok(c.query_row(
                "SELECT count(*) FROM files WHERE missing_since IS NULL",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(n, n2);
    let _ = fx.falcon;
}

#[test]
fn index_only_folders_are_not_organized() {
    let fx = fixture(Mode::IndexOnly);
    let scope = Scope {
        root_id: Some(fx.root),
        workspace_id: None,
    };
    let err = fx.db.blocking(|c| plan_for(c, scope, None)).unwrap_err();
    assert!(err.to_string().contains("managed"), "{err}");

    // Plan items from elsewhere are refused too.
    let fx2 = fixture(Mode::Managed);
    let p = make_plan(&fx2);
    fx2.db
        .blocking(|c| roots::set_mode(c, fx2.root, Mode::IndexOnly))
        .unwrap();
    let before = snapshot(fx2.dir.path());
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let r = fx2.db.blocking(|c| apply(c, &p.items, &t)).unwrap();
    assert_eq!(r.done, 0);
    assert_eq!(r.skipped.len(), p.items.len());
    assert_eq!(snapshot(fx2.dir.path()), before);
}

#[test]
fn changed_files_are_skipped_and_new_clashes_numbered() {
    let fx = fixture(Mode::Managed);
    let p = make_plan(&fx);
    let d = fx.dir.path();
    // After the plan: the invoice is edited, and someone saves a file where
    // the contract was going.
    std::fs::write(d.join("Invoice-Nov-2026.pdf"), "edited").unwrap();
    write(
        d,
        "Falcon/Contracts/2026/falcon-contract-final.pdf",
        "new one",
        SystemTime::now(),
    );
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let r = fx.db.blocking(|c| apply(c, &p.items, &t)).unwrap();
    assert_eq!(r.skipped.len(), 1);
    assert_eq!(r.skipped[0].path, "Invoice-Nov-2026.pdf");
    assert_eq!(r.skipped[0].reason, "Changed since the plan");
    assert_eq!(
        std::fs::read_to_string(d.join("Invoice-Nov-2026.pdf")).unwrap(),
        "edited"
    );
    assert_eq!(
        std::fs::read_to_string(d.join("Falcon/Contracts/2026/falcon-contract-final.pdf")).unwrap(),
        "new one"
    );
    assert_eq!(
        std::fs::read_to_string(d.join("Falcon/Contracts/2026/falcon-contract-final (2).pdf"))
            .unwrap(),
        "contract"
    );
}

#[test]
fn undo_leaves_files_that_changed_after_apply() {
    let fx = fixture(Mode::Managed);
    let p = make_plan(&fx);
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let r = fx.db.blocking(|c| apply(c, &p.items, &t)).unwrap();
    let d = fx.dir.path();
    let moved = "Falcon/Finance/2026/Invoice-Nov-2026.pdf";
    write(d, moved, "edited after", SystemTime::now());

    let u = fx.db.blocking(|c| undo(c, r.batches[0])).unwrap();
    assert!(!u.complete);
    assert_eq!(u.skipped.len(), 1);
    assert_eq!(u.skipped[0].path, moved);
    assert_eq!(u.restored, p.items.len() - 1);
    // Its folders stay, since the file is still in them.
    assert_eq!(
        std::fs::read_to_string(d.join(moved)).unwrap(),
        "edited after"
    );
    assert!(d.join("report.pdf").exists());
    let b = fx.db.blocking(|c| batches(c, Some(fx.root))).unwrap();
    assert_eq!(b[0].status, "applied", "can be tried again");

    // Undo again after putting the file back as it was: still skipped,
    // because its time changed. Nothing else happens.
    let u2 = fx.db.blocking(|c| undo(c, r.batches[0])).unwrap();
    assert_eq!(u2.restored, 0);
    assert_eq!(u2.skipped.len(), 1);
}

#[test]
fn nothing_moved_leaves_no_batch_and_no_folders() {
    let fx = fixture(Mode::Managed);
    let p = make_plan(&fx);
    let before = snapshot(fx.dir.path());
    // Every file changes after the plan.
    for i in &p.items {
        write(fx.dir.path(), &i.from, "changed", SystemTime::now());
    }
    let before_changed = snapshot(fx.dir.path());
    assert_ne!(before, before_changed);
    let t = Template::parse(DEFAULT_TEMPLATE).unwrap();
    let r = fx.db.blocking(|c| apply(c, &p.items, &t)).unwrap();
    assert_eq!(r.done, 0);
    assert!(r.batches.is_empty());
    assert_eq!(snapshot(fx.dir.path()), before_changed);
    assert!(fx.db.blocking(|c| batches(c, None)).unwrap().is_empty());
}

#[test]
fn workspace_scope_and_rule_crud() {
    let fx = fixture(Mode::Managed);
    let scope = Scope {
        root_id: None,
        workspace_id: Some(fx.orbit),
    };
    let p = fx.db.blocking(|c| plan_for(c, scope, None)).unwrap();
    assert_eq!(p.items.len(), 1);
    assert_eq!(p.items[0].from, "orbit-settlement.csv");

    let err = fx
        .db
        .blocking(|c| {
            rules::create(
                c,
                RuleInput {
                    pattern: " ".into(),
                    workspace_id: Some(fx.orbit),
                    category: None,
                    priority: 0,
                    template_id: None,
                },
            )
        })
        .unwrap_err();
    assert!(err.to_string().contains("pattern"));
    let err = fx
        .db
        .blocking(|c| {
            rules::create(
                c,
                RuleInput {
                    pattern: "*.pdf".into(),
                    workspace_id: None,
                    category: None,
                    priority: 0,
                    template_id: None,
                },
            )
        })
        .unwrap_err();
    assert!(err.to_string().contains("workspace"));
    let r = fx
        .db
        .blocking(|c| {
            rules::create(
                c,
                RuleInput {
                    pattern: "*.txt".into(),
                    workspace_id: Some(fx.orbit),
                    category: None,
                    priority: 9,
                    template_id: None,
                },
            )
        })
        .unwrap();
    let all = fx.db.blocking(|c| rules::list(c)).unwrap();
    assert_eq!(all[0].id, r.id, "highest priority first");
    let p = fx.db.blocking(|c| plan_for(c, scope, None)).unwrap();
    assert_eq!(p.items.len(), 2, "notes.txt joins Orbit by rule");
    fx.db.blocking(|c| rules::delete(c, r.id)).unwrap();
    assert_eq!(fx.db.blocking(|c| rules::list(c)).unwrap().len(), 1);

    // The template passed in is used and checked.
    let err = fx
        .db
        .blocking(|c| plan_for(c, scope, Some("{workspace}")))
        .unwrap_err();
    assert!(err.to_string().contains("{name}"));
}

#[test]
fn template_precedence_is_rule_then_workspace_then_general() {
    let files = vec![
        pf(1, "invoice-1.pdf", Some(1)), // rule template
        pf(2, "notes.txt", Some(1)),     // workspace template
        pf(3, "plain.txt", Some(2)),     // general template
    ];
    let mut workspaces: HashMap<_, _> = [ws(1, "Falcon", None), ws(2, "Orbit", None)]
        .into_iter()
        .collect();
    workspaces.get_mut(&1).unwrap().template =
        Some(Template::parse("{workspace}/ByWs/{name}").unwrap());
    let rules = vec![Rule {
        id: 1,
        pattern: "invoice*".into(),
        workspace_id: None,
        category: Some(Category::Finance),
        priority: 0,
        template_id: Some(7),
        template: Some(Template::parse("Billing/{year}/{name}").unwrap()),
    }];
    let general = Template::parse("{workspace}/{category}/{name}").unwrap();
    let p = plan(
        &files,
        &general,
        &workspaces,
        &rules,
        &taken_of(&files, &[]),
    );
    let got = targets(&p);
    assert_eq!(got["invoice-1.pdf"], "Billing/2026/invoice-1.pdf");
    assert_eq!(got["notes.txt"], "Falcon/ByWs/notes.txt");
    assert_eq!(got["plain.txt"], "Orbit/Documents/plain.txt");
}
