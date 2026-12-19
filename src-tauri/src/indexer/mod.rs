//! Indexer: scans granted roots, watches them for changes, and tracks file
//! identity (inode / File ID + quick hash) so moved files keep their
//! workspace and tags. Read-only: it never modifies anything on disk.
//!
//! All work runs on one worker thread, one job at a time, so a scan and the
//! watcher never race on the same root. Commands only queue jobs.

pub mod identity;
pub mod ignore;
pub mod roots;
pub mod scan;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use serde::Serialize;

use crate::db::Db;
use crate::error::AppResult;
use ignore::IgnoreList;
use scan::{Outcome, Phase};

/// How long the watcher waits for a burst of changes to settle.
pub const DEBOUNCE: Duration = Duration::from_millis(500);
/// How often offline roots are checked for coming back, and online ones for
/// going away (an unplugged disk).
pub const CHECK_EVERY: Duration = Duration::from_secs(30);

pub const EVENT_PROGRESS: &str = "index://progress";
pub const EVENT_CHANGED: &str = "index://changed";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Queued,
    Walking,
    Indexing,
    Idle,
    Offline,
    Error,
}

/// What the indexer is doing with one root. Sent as `index://progress`.
#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub root_id: i64,
    pub state: State,
    /// Files found so far while walking.
    pub found: usize,
    /// Files written so far while indexing, out of `total`.
    pub done: usize,
    pub total: usize,
    pub message: Option<String>,
}

impl Status {
    fn new(root_id: i64, state: State) -> Self {
        Self {
            root_id,
            state,
            found: 0,
            done: 0,
            total: 0,
            message: None,
        }
    }
}

/// Where the indexer reports to: the UI in the app, nothing in tests.
pub trait Sink: Send + Sync + 'static {
    fn progress(&self, status: &Status);
    /// Rows of a root changed; the UI should refetch.
    fn changed(&self, root_id: i64);
}

impl Sink for tauri::AppHandle {
    fn progress(&self, status: &Status) {
        use tauri::Emitter;
        let _ = self.emit(EVENT_PROGRESS, status);
    }

    fn changed(&self, root_id: i64) {
        use tauri::Emitter;
        let _ = self.emit(EVENT_CHANGED, serde_json::json!({ "root_id": root_id }));
    }
}

enum Job {
    Scan(i64),
    ScanAll,
    Changes {
        root_id: i64,
        paths: Vec<PathBuf>,
        rescan: bool,
    },
    Forget(i64),
    Check,
}

/// Handle kept in Tauri state. Cheap to clone.
#[derive(Clone)]
pub struct Indexer {
    tx: Sender<Job>,
    status: Arc<Mutex<HashMap<i64, Status>>>,
}

impl Indexer {
    /// Starts the worker thread and queues a scan of every root.
    pub fn start(db: Db, sink: impl Sink) -> Self {
        let (tx, rx) = mpsc::channel();
        let status = Arc::new(Mutex::new(HashMap::new()));
        let worker = Worker {
            db,
            sink: Box::new(sink),
            tx: tx.clone(),
            status: Arc::clone(&status),
            watchers: HashMap::new(),
        };
        std::thread::Builder::new()
            .name("qorvii-indexer".into())
            .spawn(move || worker.run(rx))
            .expect("failed to start the indexer thread");
        let ix = Self { tx, status };
        ix.send(Job::ScanAll);
        ix
    }

    fn send(&self, job: Job) {
        // The worker only stops when the app does.
        let _ = self.tx.send(job);
    }

    pub fn scan(&self, root_id: i64) {
        self.set_queued(root_id);
        self.send(Job::Scan(root_id));
    }

    pub fn scan_all(&self) {
        self.send(Job::ScanAll);
    }

    /// Stops watching a removed root.
    pub fn forget(&self, root_id: i64) {
        self.send(Job::Forget(root_id));
    }

    pub fn statuses(&self) -> Vec<Status> {
        let mut v: Vec<Status> = self
            .status
            .lock()
            .map(|m| m.values().cloned().collect())
            .unwrap_or_default();
        v.sort_by_key(|s| s.root_id);
        v
    }

    fn set_queued(&self, root_id: i64) {
        if let Ok(mut m) = self.status.lock() {
            m.entry(root_id)
                .and_modify(|s| {
                    if matches!(s.state, State::Idle | State::Error | State::Offline) {
                        s.state = State::Queued;
                    }
                })
                .or_insert_with(|| Status::new(root_id, State::Queued));
        }
    }
}

type Watcher = Debouncer<RecommendedWatcher, RecommendedCache>;

struct Worker {
    db: Db,
    sink: Box<dyn Sink>,
    tx: Sender<Job>,
    status: Arc<Mutex<HashMap<i64, Status>>>,
    watchers: HashMap<i64, Watcher>,
}

impl Worker {
    fn run(mut self, rx: Receiver<Job>) {
        loop {
            let first = match rx.recv_timeout(CHECK_EVERY) {
                Ok(job) => job,
                Err(RecvTimeoutError::Timeout) => Job::Check,
                Err(RecvTimeoutError::Disconnected) => return,
            };
            // Take everything queued meanwhile, so a burst of watcher events
            // during a long scan turns into one pass.
            let mut jobs = vec![first];
            jobs.extend(rx.try_iter());
            for job in coalesce(jobs) {
                self.handle(job);
            }
        }
    }

    fn handle(&mut self, job: Job) {
        match job {
            Job::Scan(id) => self.scan(id),
            Job::ScanAll => match self.db.blocking(|c| roots::list(c)) {
                Ok(list) => list.into_iter().for_each(|r| self.scan(r.id)),
                Err(e) => eprintln!("indexer: listing folders failed: {e}"),
            },
            Job::Changes {
                root_id,
                paths,
                rescan,
            } => {
                if rescan {
                    self.scan(root_id)
                } else {
                    self.changes(root_id, &paths)
                }
            }
            Job::Forget(id) => {
                self.watchers.remove(&id);
                if let Ok(mut m) = self.status.lock() {
                    m.remove(&id);
                }
            }
            Job::Check => self.check(),
        }
    }

    fn ignore(&self) -> IgnoreList {
        self.db
            .blocking(|c| ignore::load_for_index(c))
            .unwrap_or_else(|_| IgnoreList::defaults())
    }

    fn set(&self, status: Status) {
        self.sink.progress(&status);
        if let Ok(mut m) = self.status.lock() {
            m.insert(status.root_id, status);
        }
    }

    fn scan(&mut self, root_id: i64) {
        // Watch first, so changes made during the scan are picked up after it.
        self.ensure_watcher(root_id);
        let ignore = self.ignore();
        let mut st = Status::new(root_id, State::Walking);
        self.set(st.clone());

        let result = {
            let sink = &self.sink;
            let status = &self.status;
            scan::full_scan(&self.db, root_id, &ignore, &mut |phase| {
                match phase {
                    Phase::Walking { found } => {
                        st.state = State::Walking;
                        st.found = found;
                    }
                    Phase::Indexing { done, total } => {
                        st.state = State::Indexing;
                        st.done = done;
                        st.total = total;
                    }
                }
                sink.progress(&st);
                if let Ok(mut m) = status.lock() {
                    m.insert(root_id, st.clone());
                }
            })
        };
        self.finish(root_id, result);
    }

    fn changes(&mut self, root_id: i64, paths: &[PathBuf]) {
        if paths.is_empty() {
            return;
        }
        let ignore = self.ignore();
        let mut result = scan::apply_changes(&self.db, root_id, paths, &ignore);
        if let Err(e) = &result {
            // Don't leave the list out of date: a full scan catches up.
            eprintln!("indexer: folder {root_id}: {e}; rescanning");
            result = scan::full_scan(&self.db, root_id, &ignore, &mut |_| {});
        }
        let quiet = matches!(&result, Ok(Outcome::Done(s))
            if s.added + s.updated + s.moved + s.missing + s.ignored_removed + s.purged == 0);
        if !quiet {
            self.finish(root_id, result);
        }
    }

    fn finish(&mut self, root_id: i64, result: AppResult<Outcome>) {
        match result {
            Ok(Outcome::Done(_)) => {
                self.set(Status::new(root_id, State::Idle));
                self.sync_scripts();
            }
            Ok(Outcome::Offline) => {
                self.watchers.remove(&root_id);
                self.set(Status::new(root_id, State::Offline));
            }
            Ok(Outcome::Gone) => {
                self.watchers.remove(&root_id);
                if let Ok(mut m) = self.status.lock() {
                    m.remove(&root_id);
                }
                return;
            }
            Err(e) => {
                eprintln!("indexer: folder {root_id}: {e}");
                let mut st = Status::new(root_id, State::Error);
                st.message = Some(e.to_string());
                self.set(st);
            }
        }
        self.sink.changed(root_id);
    }

    /// Script files may have come, gone or changed.
    fn sync_scripts(&self) {
        let result = self.db.blocking(|c| crate::scripts::sync(c).map(|_| ()));
        if let Err(e) = result {
            eprintln!("indexer: registering scripts failed: {e}");
        }
    }

    fn ensure_watcher(&mut self, root_id: i64) {
        if self.watchers.contains_key(&root_id) {
            return;
        }
        let Ok(root) = self.db.blocking(|c| roots::get(c, root_id)) else {
            return;
        };
        let path = root.path_buf();
        if !roots::is_reachable(&path) {
            return;
        }
        let tx = self.tx.clone();
        let handler = move |res: DebounceEventResult| {
            let job = match res {
                Ok(events) => Job::Changes {
                    root_id,
                    rescan: events.iter().any(|e| e.need_rescan()),
                    paths: events.into_iter().flat_map(|e| e.event.paths).collect(),
                },
                Err(_) => Job::Changes {
                    root_id,
                    paths: Vec::new(),
                    rescan: true,
                },
            };
            let _ = tx.send(job);
        };
        let watcher = new_debouncer(DEBOUNCE, None, handler).and_then(|mut d| {
            d.watch(&path, RecursiveMode::Recursive)?;
            Ok(d)
        });
        match watcher {
            Ok(w) => {
                self.watchers.insert(root_id, w);
            }
            Err(e) => eprintln!("indexer: can't watch {}: {e}", path.display()),
        }
    }

    /// Notices disks coming and going, retries failed watchers, and purges
    /// rows missing for too long.
    fn check(&mut self) {
        let Ok(list) = self.db.blocking(|c| roots::list(c)) else {
            return;
        };
        for root in list {
            let reachable = roots::is_reachable(&root.path_buf());
            if root.online && !reachable {
                self.watchers.remove(&root.id);
                let _ = self.db.blocking(|c| roots::set_online(c, root.id, false));
                self.set(Status::new(root.id, State::Offline));
                self.sink.changed(root.id);
            } else if !root.online && reachable {
                self.scan(root.id);
            } else if reachable {
                self.ensure_watcher(root.id);
                if let Ok(n) = self.db.blocking(|c| scan::purge_missing(c, root.id))
                    && n > 0
                {
                    self.sink.changed(root.id);
                }
            }
        }
    }
}

/// Merges a run of jobs: a scan of a root makes its pending changes
/// redundant, changes to one root are joined, and duplicates are dropped.
fn coalesce(jobs: Vec<Job>) -> Vec<Job> {
    let mut out: Vec<Job> = Vec::new();
    for job in jobs {
        match job {
            Job::Changes {
                root_id,
                paths,
                rescan,
            } => {
                if out
                    .iter()
                    .any(|j| matches!(j, Job::Scan(id) if *id == root_id))
                {
                    continue;
                }
                if let Some(Job::Changes {
                    paths: p,
                    rescan: r,
                    ..
                }) = out
                    .iter_mut()
                    .find(|j| matches!(j, Job::Changes { root_id: id, .. } if *id == root_id))
                {
                    p.extend(paths);
                    *r |= rescan;
                } else {
                    out.push(Job::Changes {
                        root_id,
                        paths,
                        rescan,
                    });
                }
            }
            Job::Scan(id) => {
                out.retain(|j| !matches!(j, Job::Changes { root_id, .. } if *root_id == id));
                if !out.iter().any(|j| matches!(j, Job::Scan(x) if *x == id)) {
                    out.push(Job::Scan(id));
                }
            }
            Job::ScanAll => {
                if !out.iter().any(|j| matches!(j, Job::ScanAll)) {
                    out.push(Job::ScanAll);
                }
            }
            Job::Check => {
                if !out.iter().any(|j| matches!(j, Job::Check)) {
                    out.push(Job::Check);
                }
            }
            Job::Forget(id) => out.push(Job::Forget(id)),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Instant;

    #[derive(Default)]
    struct Counter(AtomicUsize);

    impl Sink for Arc<Counter> {
        fn progress(&self, _: &Status) {}
        fn changed(&self, _: i64) {
            self.0.fetch_add(1, Ordering::SeqCst);
        }
    }

    fn wait_for(what: &str, mut f: impl FnMut() -> bool) {
        let start = Instant::now();
        while !f() {
            assert!(
                start.elapsed() < Duration::from_secs(15),
                "timed out: {what}"
            );
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn paths(db: &Db) -> Vec<(i64, String, bool)> {
        db.blocking(|c| {
            Ok(c.prepare(
                "SELECT id, rel_path, missing_since IS NOT NULL FROM files ORDER BY rel_path",
            )?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<Vec<_>, _>>()?)
        })
        .unwrap()
    }

    #[test]
    fn coalesce_merges_changes_and_lets_scans_win() {
        let ch = |id, p: &str| Job::Changes {
            root_id: id,
            paths: vec![PathBuf::from(p)],
            rescan: false,
        };
        let out = coalesce(vec![
            ch(1, "a"),
            ch(2, "b"),
            ch(1, "c"),
            Job::Scan(2),
            ch(2, "d"),
        ]);
        assert_eq!(out.len(), 2);
        assert!(matches!(&out[0], Job::Changes { root_id: 1, paths, .. } if paths.len() == 2));
        assert!(matches!(&out[1], Job::Scan(2)));
    }

    /// End to end with a real watcher: add, rename, delete.
    #[test]
    fn watcher_follows_the_disk() {
        let db = Db::open_in_memory().unwrap();
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "a").unwrap();
        let root = db
            .blocking(|c| roots::add(c, dir.path().to_str().unwrap()))
            .unwrap();
        let counter = Arc::new(Counter::default());
        let ix = Indexer::start(db.clone(), Arc::clone(&counter));

        wait_for("initial scan", || paths(&db).len() == 1);
        wait_for("idle", || {
            ix.statuses()
                .iter()
                .any(|s| s.root_id == root.id && s.state == State::Idle)
        });
        let id = paths(&db)[0].0;
        // FSEvents can deliver events from before the watch started; let them pass.
        std::thread::sleep(Duration::from_millis(1200));

        let base = root.path_buf();
        std::fs::rename(base.join("a.txt"), base.join("b.txt")).unwrap();
        wait_for("rename", || paths(&db) == vec![(id, "b.txt".into(), false)]);

        std::fs::write(base.join("c.txt"), "c").unwrap();
        wait_for("create", || paths(&db).len() == 2);

        std::fs::remove_file(base.join("b.txt")).unwrap();
        wait_for("delete", || {
            paths(&db).contains(&(id, "b.txt".into(), true))
        });
        assert!(counter.0.load(Ordering::SeqCst) > 0);
    }
}
