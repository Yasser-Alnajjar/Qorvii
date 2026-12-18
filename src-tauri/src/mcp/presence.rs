//! Who is connected: each MCP server process leaves a small file in the data
//! folder and touches it every few seconds while it runs. The app reads the
//! folder to show whether an AI tool is connected, so the indicator reflects
//! a process that is actually alive, not a setting.
//!
//! Files rather than database rows: a heartbeat in the database would wake the
//! app's "another process changed the data" watcher every few seconds. A
//! process that is killed can't tidy up after itself, so a file that has not
//! been touched for [`STALE`] no longer counts, and old ones are swept away.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

pub const DIR: &str = "mcp-clients";
/// How often a running server touches its file.
pub const BEAT: Duration = Duration::from_secs(10);
/// A file untouched for this long belongs to a process that is gone.
pub const STALE: Duration = Duration::from_secs(35);
/// Files this old are deleted when someone looks.
const SWEEP: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Client {
    pub pid: u32,
    /// Seconds since the Unix epoch.
    pub started_at: u64,
    pub read_only: bool,
}

/// A server's own file. Removed when this is dropped, on a clean exit.
pub struct Presence {
    path: PathBuf,
    stop: Arc<AtomicBool>,
}

impl Presence {
    /// Announces this process and keeps doing so until dropped. Failing to
    /// write (a read-only folder, say) is not worth stopping the server for.
    pub fn start(data_dir: &Path, read_only: bool) -> Option<Self> {
        let dir = data_dir.join(DIR);
        fs::create_dir_all(&dir).ok()?;
        let client = Client {
            pid: std::process::id(),
            started_at: now_secs(),
            read_only,
        };
        let path = dir.join(format!("{}.json", client.pid));
        write(&path, &client).ok()?;

        let stop = Arc::new(AtomicBool::new(false));
        let (beat_path, beat_stop) = (path.clone(), Arc::clone(&stop));
        std::thread::spawn(move || {
            while !beat_stop.load(Ordering::Relaxed) {
                std::thread::sleep(BEAT);
                if beat_stop.load(Ordering::Relaxed) {
                    break;
                }
                let _ = write(&beat_path, &client);
            }
        });
        Some(Self { path, stop })
    }
}

impl Drop for Presence {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        let _ = fs::remove_file(&self.path);
    }
}

fn write(path: &Path, client: &Client) -> std::io::Result<()> {
    let text = serde_json::to_string(client).map_err(std::io::Error::other)?;
    fs::write(path, text)
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// The servers that touched their file within [`STALE`] of `now`, oldest first.
pub fn active(data_dir: &Path, now: SystemTime) -> Vec<Client> {
    let Ok(entries) = fs::read_dir(data_dir.join(DIR)) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let age = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| now.duration_since(t).ok())
            .unwrap_or_default();
        if age >= SWEEP {
            let _ = fs::remove_file(&path);
            continue;
        }
        if age >= STALE {
            continue;
        }
        if let Some(client) = fs::read_to_string(&path)
            .ok()
            .and_then(|t| serde_json::from_str::<Client>(&t).ok())
        {
            out.push(client);
        }
    }
    out.sort_by_key(|c| (c.started_at, c.pid));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;

    fn put(dir: &Path, pid: u32, started: u64, read_only: bool, age: Duration) {
        let d = dir.join(DIR);
        fs::create_dir_all(&d).unwrap();
        let path = d.join(format!("{pid}.json"));
        write(
            &path,
            &Client {
                pid,
                started_at: started,
                read_only,
            },
        )
        .unwrap();
        let f = File::options().write(true).open(&path).unwrap();
        f.set_modified(SystemTime::now() - age).unwrap();
    }

    #[test]
    fn counts_only_servers_that_touched_their_file_recently() {
        let t = tempfile::tempdir().unwrap();
        put(t.path(), 2, 200, true, Duration::from_secs(5));
        put(t.path(), 1, 100, false, Duration::from_secs(20));
        put(t.path(), 3, 300, false, Duration::from_secs(120)); // gone without tidying up
        let got = active(t.path(), SystemTime::now());
        assert_eq!(got.iter().map(|c| c.pid).collect::<Vec<_>>(), vec![1, 2]);
        assert!(got[1].read_only && !got[0].read_only);
    }

    #[test]
    fn ignores_junk_and_a_missing_folder() {
        let t = tempfile::tempdir().unwrap();
        assert!(active(t.path(), SystemTime::now()).is_empty());
        let d = t.path().join(DIR);
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("9.json"), "not json").unwrap();
        assert!(active(t.path(), SystemTime::now()).is_empty());
    }

    #[test]
    fn sweeps_files_a_day_old() {
        let t = tempfile::tempdir().unwrap();
        put(t.path(), 7, 1, false, Duration::from_secs(2 * 24 * 60 * 60));
        assert!(active(t.path(), SystemTime::now()).is_empty());
        assert!(!t.path().join(DIR).join("7.json").exists());
    }

    #[test]
    fn a_running_server_is_seen_and_leaves_when_dropped() {
        let t = tempfile::tempdir().unwrap();
        let p = Presence::start(t.path(), true).unwrap();
        let seen = active(t.path(), SystemTime::now());
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].pid, std::process::id());
        assert!(seen[0].read_only);
        drop(p);
        assert!(active(t.path(), SystemTime::now()).is_empty());
    }
}
