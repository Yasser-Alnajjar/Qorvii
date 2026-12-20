use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::runner::{RunEvent, RunSink, Runner, prepare};
use super::secrets::{MemoryStore, SecretStore, account};
use super::*;
use crate::db::Db;
use crate::indexer::ignore::IgnoreList;
use crate::indexer::scan;
use crate::workspaces::{self, EnvVar, NewWorkspace};

fn write(dir: &Path, rel: &str, text: &str) {
    let p = dir.join(rel);
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(p, text).unwrap();
}

/// A temp folder added as a root and scanned. Returns the db and folder.
fn setup(files: &[(&str, &str)]) -> (Db, tempfile::TempDir, i64) {
    let db = Db::open_in_memory().unwrap();
    let dir = tempfile::tempdir().unwrap();
    for (rel, text) in files {
        write(dir.path(), rel, text);
    }
    let root = db
        .blocking(|c| crate::indexer::roots::add(c, dir.path().to_str().unwrap()))
        .unwrap();
    rescan(&db, root.id);
    (db, dir, root.id)
}

fn rescan(db: &Db, root_id: i64) {
    scan::full_scan(db, root_id, &IgnoreList::defaults(), &mut |_| {}).unwrap();
    db.blocking(|c| {
        sync(c)?;
        Ok(())
    })
    .unwrap();
}

fn names(db: &Db) -> Vec<String> {
    db.blocking(|c| list(c, None))
        .unwrap()
        .into_iter()
        .map(|s| s.name)
        .collect()
}

fn add_root_folder(db: &Db, root_id: i64) {
    let path = root_path(db, root_id);
    db.blocking(|c| add_folder(c, &path, 1)).unwrap();
}

fn root_path(db: &Db, root_id: i64) -> String {
    db.blocking(|c| crate::indexer::roots::get(c, root_id))
        .unwrap()
        .path
}

const DEPLOY_PY: &str = "# @name: Deploy staging
# @workspace: falcon
# @param: host = staging.falcon.internal
# @param: branch
# @secret: DEPLOY_TOKEN
# @confirm: true
import os
";

#[test]
fn script_files_in_added_folders_become_scripts() {
    let (db, _dir, root) = setup(&[
        ("scripts/deploy_staging.py", DEPLOY_PY),
        (
            "scripts/sync-fleet.js",
            "// @param: since\nconsole.log(1)\n",
        ),
        ("scripts/tail.sh", "echo hi\n"),
        ("scripts/notes.txt", "not a script"),
        ("other/outside.py", "print(1)\n"),
        ("node_modules/pkg/index.js", "module.exports = 1\n"),
    ]);
    // No script folder needed; ignored paths such as node_modules stay out.
    assert_eq!(
        names(&db),
        vec!["Deploy staging", "Outside", "Sync fleet", "Tail"]
    );

    let all = db.blocking(|c| list(c, None)).unwrap();
    let deploy = &all[0];
    assert_eq!(deploy.runtime, Runtime::Python);
    assert!(deploy.confirm);
    assert_eq!(deploy.secrets, vec!["DEPLOY_TOKEN"]);
    assert_eq!(deploy.params.len(), 2);
    assert_eq!(deploy.workspace_hint.as_deref(), Some("falcon"));
    // A .sh runs on Windows too, with Git Bash or WSL.
    let tail = &all[3];
    assert_eq!(tail.platforms, vec![Platform::Mac, Platform::Windows]);
    assert!(tail.available);

    // A script folder still counts its scripts; removing it keeps them.
    let path = format!("{}/scripts", root_path(&db, root));
    let (folder, added) = db.blocking(|c| add_folder(c, &path, 1)).unwrap();
    assert_eq!(added, None);
    assert_eq!(folder.rel_dir, "scripts");
    assert_eq!(folder.script_count, 3);
    db.blocking(|c| remove_folder(c, folder.id)).unwrap();
    assert_eq!(names(&db).len(), 4);
}

#[test]
fn same_name_files_are_one_script() {
    let (db, dir, root) = setup(&[
        ("deploy.sh", "# @name: Deploy\n# @param: env = staging\n"),
        (
            "deploy.ps1",
            "# @name: Deploy (Windows)\n# @secret: TOKEN\n",
        ),
        ("sub/deploy.py", "print(1)\n"),
    ]);
    add_root_folder(&db, root);
    let all = db.blocking(|c| list(c, None)).unwrap();
    assert_eq!(all.len(), 2, "{:?}", names(&db));
    let both = all.iter().find(|s| s.variants.len() == 2).unwrap();
    // The file for this computer comes first and names the script.
    if cfg!(windows) {
        assert_eq!(both.runtime, Runtime::Powershell);
        assert_eq!(both.name, "Deploy (Windows)");
    } else {
        assert_eq!(both.runtime, Runtime::Shell);
        assert_eq!(both.name, "Deploy");
    }
    assert_eq!(both.platforms, vec![Platform::Mac, Platform::Windows]);
    assert_eq!(both.secrets, vec!["TOKEN"]);
    assert_eq!(both.params[0].name, "ENV");

    // A run belongs to the script; it keeps its id when a file goes.
    let id = both.id;
    db.blocking(|c| {
        c.execute("INSERT INTO script_runs (script_id) VALUES (?1)", [id])?;
        Ok(())
    })
    .unwrap();
    std::fs::remove_file(dir.path().join("deploy.ps1")).unwrap();
    rescan(&db, root);
    let s = db.blocking(|c| get(c, id)).unwrap();
    assert_eq!(s.variants.len(), 1);
    assert!(s.last_run.is_some());
}

#[test]
fn header_changes_are_picked_up_and_renames_keep_the_script() {
    let (db, dir, root) = setup(&[("a.py", "# @name: First\n")]);
    add_root_folder(&db, root);
    let id = db.blocking(|c| list(c, None)).unwrap()[0].id;
    let stats = db.blocking(sync).unwrap();
    assert_eq!(stats.headers_read, 0, "unchanged files aren't read again");

    std::thread::sleep(Duration::from_millis(20));
    write(dir.path(), "a.py", "# @name: Second\n# @confirm\n");
    // Make sure the mtime moves even on coarse file systems.
    let f = std::fs::File::options()
        .write(true)
        .open(dir.path().join("a.py"))
        .unwrap();
    f.set_modified(std::time::SystemTime::now() + Duration::from_secs(5))
        .unwrap();
    rescan(&db, root);
    let s = db.blocking(|c| get(c, id)).unwrap();
    assert_eq!((s.name.as_str(), s.confirm), ("Second", true));

    std::fs::rename(dir.path().join("a.py"), dir.path().join("b.py")).unwrap();
    rescan(&db, root);
    let all = db.blocking(|c| list(c, None)).unwrap();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].id, id, "a rename keeps the script");

    std::fs::remove_file(dir.path().join("b.py")).unwrap();
    rescan(&db, root);
    assert!(names(&db).is_empty());
}

#[test]
fn workspace_comes_from_header_or_folder() {
    let (db, _dir, root) = setup(&[
        ("x/deploy.py", "# @workspace: company-x\n"),
        ("x/plain.py", "print(1)\n"),
    ]);
    let ws = db
        .blocking(|c| {
            workspaces::create(
                c,
                NewWorkspace {
                    name: "Company X".into(),
                    color: None,
                    env: vec![],
                },
            )
        })
        .unwrap()
        .id;
    let orbit = db
        .blocking(|c| {
            workspaces::create(
                c,
                NewWorkspace {
                    name: "Orbit Payments".into(),
                    color: None,
                    env: vec![],
                },
            )
        })
        .unwrap()
        .id;
    db.blocking(|c| crate::files::assign::assign_folder(c, root, "x", Some(orbit)))
        .unwrap();
    add_root_folder(&db, root);
    let all = db.blocking(|c| list(c, None)).unwrap();
    let by_name = |n: &str| all.iter().find(|s| s.name == n).unwrap();
    assert_eq!(by_name("Deploy").workspace_id, Some(ws));
    assert_eq!(by_name("Plain").workspace_id, Some(orbit));
    assert_eq!(db.blocking(|c| list(c, Some(ws))).unwrap().len(), 1);
}

#[test]
fn saved_commands() {
    let db = Db::open_in_memory().unwrap();
    db.blocking(|c| Ok(c.execute("INSERT INTO workspaces (id, name) VALUES (1, 'Home')", [])?))
        .unwrap();
    let input = CommandInput {
        name: " Clear  cache ".into(),
        command: "rm -rf ./cache".into(),
        workspace_id: 1,
        params: vec![Param {
            name: "dir".into(),
            default: Some("x".into()),
        }],
        secrets: vec![],
        confirm: true,
        platforms: None,
    };
    let s = db.blocking(|c| create_command(c, input.clone())).unwrap();
    assert_eq!(s.name, "Clear cache");
    assert_eq!(s.runtime, Runtime::Command);
    assert_eq!(s.params[0].name, "DIR");
    assert!(s.available);

    let mut bad = input.clone();
    bad.command = "  ".into();
    assert_eq!(
        db.blocking(|c| create_command(c, bad)).unwrap_err().kind(),
        "invalid"
    );
    let mut bad = input.clone();
    bad.secrets = vec!["DIR".into()];
    assert!(db.blocking(|c| create_command(c, bad)).is_err());

    let mut edit = input.clone();
    edit.name = "Renamed".into();
    assert_eq!(
        db.blocking(|c| update_command(c, s.id, edit)).unwrap().name,
        "Renamed"
    );
    // Survives a sync with no script folders.
    db.blocking(sync).unwrap();
    db.blocking(|c| delete_command(c, s.id)).unwrap();
    assert!(names(&db).is_empty());
}

#[test]
fn file_scripts_cant_be_edited_as_commands() {
    let (db, _dir, root) = setup(&[("a.py", "")]);
    add_root_folder(&db, root);
    let id = db.blocking(|c| list(c, None)).unwrap()[0].id;
    assert_eq!(
        db.blocking(|c| delete_command(c, id)).unwrap_err().kind(),
        "invalid"
    );
}

#[test]
fn humanizes_file_names() {
    assert_eq!(humanize("deploy_staging"), "Deploy staging");
    assert_eq!(humanize("sync-fleet-data"), "Sync fleet data");
    assert_eq!(humanize("x"), "X");
}

// ------------------------------------------------------------------ runner

#[derive(Default)]
struct Collect(Mutex<Vec<RunEvent>>);

impl RunSink for Arc<Collect> {
    fn send(&self, e: RunEvent) {
        self.0.lock().unwrap().push(e);
    }
}

impl Collect {
    fn exit(&self) -> Option<(String, Option<i64>)> {
        self.0.lock().unwrap().iter().find_map(|e| match e {
            RunEvent::Exit {
                status, exit_code, ..
            } => Some((status.clone(), *exit_code)),
            _ => None,
        })
    }

    fn wait(&self) -> (String, Option<i64>) {
        let start = Instant::now();
        loop {
            if let Some(x) = self.exit() {
                return x;
            }
            assert!(start.elapsed() < Duration::from_secs(20), "run didn't end");
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    fn lines(&self, err: bool) -> Vec<String> {
        self.0
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| match (e, err) {
                (RunEvent::Stdout { text }, false) | (RunEvent::Stderr { text }, true) => {
                    Some(text.clone())
                }
                _ => None,
            })
            .collect()
    }
}

/// A shell script in a script folder, in workspace Falcon with Env.
#[cfg(unix)]
fn shell_script(body: &str) -> (Db, tempfile::TempDir, i64, Arc<MemoryStore>) {
    let (db, dir, root) = setup(&[("run.sh", body)]);
    let ws = db
        .blocking(|c| {
            workspaces::create(
                c,
                NewWorkspace {
                    name: "Falcon".into(),
                    color: None,
                    env: vec![
                        EnvVar {
                            key: "HOST".into(),
                            value: "from-env".into(),
                        },
                        EnvVar {
                            key: "VPN".into(),
                            value: "office".into(),
                        },
                    ],
                },
            )
        })
        .unwrap()
        .id;
    add_root_folder(&db, root);
    let id = db.blocking(|c| list(c, None)).unwrap()[0].id;
    db.blocking(|c| {
        c.execute("UPDATE scripts SET workspace_id = ?1", [ws])?;
        Ok(())
    })
    .unwrap();
    // Keep the header's workspace from undoing that on the next sync.
    let store = Arc::new(MemoryStore::default());
    store
        .set(&account(Some(ws), "TOKEN"), "s3cr3t-value")
        .unwrap();
    (db, dir, id, store)
}

#[cfg(unix)]
const ENV_SCRIPT: &str = "# @param: host
# @param: branch = main
# @param: extra = d
# @secret: TOKEN
echo \"host=$HOST branch=$BRANCH extra=$EXTRA vpn=$VPN\"
echo \"token=$TOKEN\"
echo oops >&2
exit 3
";

#[cfg(unix)]
#[test]
fn params_come_from_form_then_env_then_default() {
    let (db, dir, id, store) = shell_script(ENV_SCRIPT);
    let runner = Runner::new(db.clone(), store, dir.path().join("logs"));
    let out = Arc::new(Collect::default());
    let values = HashMap::from([("branch".to_string(), "feature".to_string())]);
    let run_id = runner.start(id, values, Arc::clone(&out)).unwrap();
    assert_eq!(out.wait(), ("failed".into(), Some(3)));
    assert_eq!(
        out.lines(false),
        vec![
            "host=from-env branch=feature extra=d vpn=office",
            "token=•••"
        ]
    );
    assert_eq!(out.lines(true), vec!["oops"]);

    // Recorded, with a log that never holds the secret.
    let runs = db.blocking(|c| runs(c, id, 5)).unwrap();
    assert_eq!(runs[0].id, run_id);
    assert_eq!(runs[0].status, "failed");
    assert_eq!(runs[0].exit_code, Some(3));
    let log = db.blocking(|c| runner::read_log(c, run_id)).unwrap();
    assert!(log.contains("[stderr] oops"), "{log}");
    assert!(log.contains("token=•••"));
    assert!(!log.contains("s3cr3t"));
    assert!(runner.active().is_empty());
}

#[cfg(unix)]
#[test]
fn missing_values_and_secrets_stop_before_running() {
    let (db, _dir, id, _) = shell_script(ENV_SCRIPT);
    let empty = MemoryStore::default();
    let err = db
        .blocking(|c| prepare(c, &empty, id, &HashMap::new(), "/usr/bin:/bin"))
        .unwrap_err();
    assert!(err.to_string().contains("TOKEN isn't set"), "{err}");

    db.blocking(|c| {
        c.execute("UPDATE workspaces SET env_json = '{}'", [])?;
        Ok(())
    })
    .unwrap();
    let store = MemoryStore::default();
    let ws: i64 = db
        .blocking(|c| Ok(c.query_row("SELECT id FROM workspaces", [], |r| r.get(0))?))
        .unwrap();
    store.set(&account(Some(ws), "TOKEN"), "x").unwrap();
    let err = db
        .blocking(|c| prepare(c, &store, id, &HashMap::new(), "/usr/bin:/bin"))
        .unwrap_err();
    assert!(err.to_string().starts_with("HOST has no value"), "{err}");
}

#[cfg(unix)]
#[test]
fn stop_ends_the_script_and_what_it_started() {
    let (db, dir, id, store) =
        shell_script("echo started\nsleep 30 &\necho $! > child.pid\nsleep 30\n");
    let runner = Runner::new(db, store, dir.path().join("logs"));
    let out = Arc::new(Collect::default());
    let run_id = runner.start(id, HashMap::new(), Arc::clone(&out)).unwrap();
    let start = Instant::now();
    while out.lines(false).is_empty() {
        assert!(start.elapsed() < Duration::from_secs(10));
        std::thread::sleep(Duration::from_millis(20));
    }
    // "started" is printed before the script writes the child's pid.
    let pid_file = dir.path().join("child.pid");
    while !std::fs::read_to_string(&pid_file).is_ok_and(|t| t.trim().parse::<i32>().is_ok()) {
        assert!(start.elapsed() < Duration::from_secs(10), "no child pid");
        std::thread::sleep(Duration::from_millis(20));
    }
    let pid: i32 = std::fs::read_to_string(&pid_file)
        .unwrap()
        .trim()
        .parse()
        .unwrap();
    assert!(
        runner
            .start(id, HashMap::new(), Arc::new(Collect::default()))
            .is_err(),
        "one run at a time"
    );
    runner.stop(run_id).unwrap();
    assert_eq!(out.wait().0, "stopped");
    assert!(start.elapsed() < Duration::from_secs(10));
    // The background sleep is gone too.
    let alive = std::process::Command::new("kill")
        .args(["-0", &pid.to_string()])
        .status()
        .unwrap()
        .success();
    assert!(!alive, "child {pid} survived the stop");
}

#[cfg(unix)]
#[test]
fn timeout_stops_a_run() {
    let (db, dir, id, store) = shell_script("sleep 30\n");
    db.blocking(|c| {
        c.execute(
            "INSERT INTO settings (key, value) VALUES ('script_timeout_secs', '1')",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    let runner = Runner::new(db, store, dir.path().join("logs"));
    let out = Arc::new(Collect::default());
    runner.start(id, HashMap::new(), Arc::clone(&out)).unwrap();
    assert_eq!(out.wait().0, "timeout");
}

#[cfg(unix)]
#[test]
fn saved_commands_run_in_a_login_shell() {
    let db = Db::open_in_memory().unwrap();
    db.blocking(|c| Ok(c.execute("INSERT INTO workspaces (id, name) VALUES (1, 'Home')", [])?))
        .unwrap();
    let dir = tempfile::tempdir().unwrap();
    let s = db
        .blocking(|c| {
            create_command(
                c,
                CommandInput {
                    name: "Say".into(),
                    command: "echo \"hi $WHO\"".into(),
                    workspace_id: 1,
                    params: vec![Param {
                        name: "WHO".into(),
                        default: Some("there".into()),
                    }],
                    secrets: vec![],
                    confirm: false,
                    platforms: None,
                },
            )
        })
        .unwrap();
    let runner = Runner::new(db, Arc::new(MemoryStore::default()), dir.path().join("l"));
    let out = Arc::new(Collect::default());
    runner
        .start(s.id, HashMap::new(), Arc::clone(&out))
        .unwrap();
    assert_eq!(out.wait(), ("ok".into(), Some(0)));
    assert!(out.lines(false).contains(&"hi there".to_string()));
}

/// The same .py file through the real interpreter, when there is one.
#[test]
fn python_scripts_run_when_python_is_installed() {
    let path = runner::login_path();
    let py = if cfg!(windows) { "py" } else { "python3" };
    if runner::which(py, &path).is_none() {
        eprintln!("skipped: no {py}");
        return;
    }
    let (db, dir, root) = setup(&[(
        "hello.py",
        "# @param: name = world\nimport os, sys\nprint('hello ' + os.environ['NAME'])\nprint('ü', file=sys.stderr)\n",
    )]);
    add_root_folder(&db, root);
    let id = db.blocking(|c| list(c, None)).unwrap()[0].id;
    let runner = Runner::new(db, Arc::new(MemoryStore::default()), dir.path().join("l"));
    let out = Arc::new(Collect::default());
    runner.start(id, HashMap::new(), Arc::clone(&out)).unwrap();
    assert_eq!(out.wait(), ("ok".into(), Some(0)));
    assert_eq!(out.lines(false), vec!["hello world"]);
    assert_eq!(out.lines(true), vec!["ü"]);
}

#[test]
fn missing_interpreters_say_what_to_install() {
    let err = runner::interpreter(Runtime::Node, Some(Path::new("/x.js")), None, "").unwrap_err();
    assert!(err.to_string().contains("Node.js isn't installed"), "{err}");
    let err = runner::interpreter(Runtime::Python, Some(Path::new("/x.py")), None, "").unwrap_err();
    assert!(err.to_string().contains("Python 3"), "{err}");
}

#[test]
fn windows_paths_for_git_bash_and_wsl() {
    assert_eq!(
        runner::git_bash_path(Path::new(r"C:\Users\me\deploy.sh")),
        "C:/Users/me/deploy.sh"
    );
    assert_eq!(
        runner::wsl_path(Path::new(r"D:\work\Example Co\deploy.sh")).unwrap(),
        "/mnt/d/work/Example Co/deploy.sh"
    );
    // A network share has no drive letter for WSL.
    let err = runner::wsl_path(Path::new(r"\\server\share\x.sh")).unwrap_err();
    assert!(err.to_string().contains("Git for Windows"), "{err}");
}

#[test]
fn wslenv_passes_script_variables_and_keeps_the_rest() {
    let names = vec!["HOST".to_string(), "DEPLOY_TOKEN".to_string()];
    assert_eq!(runner::wslenv(&names, None), "HOST/u:DEPLOY_TOKEN/u");
    // Already listed (any case, any flag) stays as it was.
    assert_eq!(
        runner::wslenv(&names, Some("USERPROFILE/p:host/w")),
        "USERPROFILE/p:host/w:DEPLOY_TOKEN/u"
    );
}

#[test]
fn a_script_file_can_be_read_but_nothing_else() {
    let (db, _dir, _root) = setup(&[("deploy.sh", "#!/bin/sh\necho hi\n"), ("notes.txt", "x")]);
    let ids = db
        .blocking(|c| list(c, None))
        .unwrap()
        .into_iter()
        .flat_map(|s| s.variants)
        .map(|v| v.file_id)
        .collect::<Vec<_>>();
    assert_eq!(ids.len(), 1);
    let src = db.blocking(|c| source(c, ids[0])).unwrap();
    assert_eq!(src.text, "#!/bin/sh\necho hi\n");
    assert!(!src.truncated);
    // A file that is not part of a script is refused.
    let other: i64 = db
        .blocking(|c| {
            Ok(
                c.query_row("SELECT id FROM files WHERE name = 'notes.txt'", [], |r| {
                    r.get(0)
                })?,
            )
        })
        .unwrap();
    assert_eq!(
        db.blocking(|c| source(c, other)).unwrap_err().kind(),
        "not_found"
    );
}

#[test]
fn an_ignored_script_goes_and_comes_back_without_touching_its_file() {
    let (db, dir, root) = setup(&[("deploy.sh", "echo a\n"), ("backup.sh", "echo b\n")]);
    db.blocking(|c| Ok(c.execute("INSERT INTO workspaces (id, name) VALUES (1, 'Home')", [])?))
        .unwrap();
    db.blocking(|c| Ok(c.execute("UPDATE scripts SET workspace_id = 1", [])?))
        .unwrap();
    assert_eq!(names(&db).len(), 2);
    let deploy = db
        .blocking(|c| list(c, None))
        .unwrap()
        .into_iter()
        .find(|s| s.name == "Deploy")
        .unwrap();
    db.blocking(|c| ignore(c, deploy.id)).unwrap();
    assert_eq!(names(&db), vec!["Backup"]);
    assert!(dir.path().join("deploy.sh").exists());
    // It stays out through a rescan.
    rescan(&db, root);
    assert_eq!(names(&db), vec!["Backup"]);
    let gone = db.blocking(|c| ignored(c, 1)).unwrap();
    assert_eq!(gone.len(), 1);
    assert_eq!(
        (gone[0].name.as_str(), gone[0].rel_path.as_str()),
        ("Deploy", "deploy.sh")
    );
    db.blocking(|c| unignore(c, gone[0].root_id, &gone[0].rel_path))
        .unwrap();
    assert_eq!(names(&db).len(), 2);
    assert!(db.blocking(|c| ignored(c, 1)).unwrap().is_empty());
}

#[test]
fn a_script_file_can_be_saved_in_place() {
    let (db, dir, _root) = setup(&[("deploy.sh", "echo a\n")]);
    let id = db
        .blocking(|c| list(c, None))
        .unwrap()
        .into_iter()
        .flat_map(|s| s.variants)
        .map(|v| v.file_id)
        .next()
        .unwrap();
    db.blocking(|c| save_source(c, id, "echo b\n")).unwrap();
    assert_eq!(
        std::fs::read_to_string(dir.path().join("deploy.sh")).unwrap(),
        "echo b\n"
    );
    assert_eq!(db.blocking(|c| source(c, id)).unwrap().text, "echo b\n");
    // Only a script's own file can be saved.
    assert!(db.blocking(|c| save_source(c, id + 999, "x")).is_err());
}
