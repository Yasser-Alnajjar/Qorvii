//! Runs scripts with live output.
//!
//! - **macOS:** PATH is read once from `zsh -l`, because apps opened from
//!   Finder don't get the user's PATH. `.sh` runs with `/bin/zsh -l`.
//! - **Windows:** `pwsh`, or `powershell.exe -NoProfile -ExecutionPolicy
//!   Bypass -File` without it. `.sh` runs with Git Bash when Git for Windows
//!   is installed, otherwise in WSL (`wsl.exe -e bash -l`), with the file's
//!   path turned into `/mnt/c/...` and the script's variables passed through
//!   `WSLENV`.
//! - **Python / Node:** `python3` on macOS, `py -3` then `python` on Windows;
//!   `node` on both. A missing interpreter gets a message that says what to
//!   install.
//! - Params are upper-case environment variables: the value typed in the
//!   form, then the workspace Env, then the header default. The workspace
//!   Env is passed as is, and secrets come from the OS keychain.
//! - Output goes to a [`RunSink`] line by line, stdout and stderr apart,
//!   with secret values masked, and to a log file in the app data folder.
//! - Stop ends the script and everything it started: a process group on
//!   macOS, a Job Object on Windows. A run that passes the timeout is
//!   stopped the same way.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, mpsc};
use std::time::{Duration, Instant};

use process_wrap::std::*;
use rusqlite::{Connection, params};
use serde::Serialize;

use super::Runtime;
use super::header::Platform;
use super::secrets::{self, Scrubber, SecretStore};
use crate::db::Db;
use crate::error::{AppError, AppResult};

/// Default timeout when the setting is absent: 30 minutes.
pub const DEFAULT_TIMEOUT_SECS: u64 = 30 * 60;
pub const SETTING_TIMEOUT: &str = "script_timeout_secs";
/// How long a stopped script gets to exit before it's killed.
const GRACE: Duration = Duration::from_secs(3);
/// Output lines kept per line, so a runaway line can't eat memory.
const LINE_MAX: usize = 16 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RunEvent {
    Started {
        run_id: i64,
        script_id: i64,
        runtime: Runtime,
        /// What runs, as a shell would show it.
        command_line: String,
    },
    Stdout {
        text: String,
    },
    Stderr {
        text: String,
    },
    Exit {
        run_id: i64,
        /// ok, failed, stopped, timeout or error.
        status: String,
        exit_code: Option<i64>,
        duration_ms: i64,
        message: Option<String>,
    },
}

/// Where a run's events go: a Tauri channel in the app, a list in tests.
pub trait RunSink: Send + Sync + 'static {
    fn send(&self, event: RunEvent);
}

impl RunSink for tauri::ipc::Channel<RunEvent> {
    fn send(&self, event: RunEvent) {
        let _ = tauri::ipc::Channel::send(self, event);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ActiveRun {
    pub run_id: i64,
    pub script_id: i64,
}

struct Running {
    script_id: i64,
    child: Mutex<Box<dyn ChildWrapper>>,
    stop: AtomicBool,
}

/// Kept in Tauri state. Cheap to clone.
#[derive(Clone)]
pub struct Runner {
    db: Db,
    secrets: Arc<dyn SecretStore>,
    log_dir: PathBuf,
    runs: Arc<Mutex<HashMap<i64, Arc<Running>>>>,
    path: Arc<OnceLock<String>>,
}

/// Everything needed to start a process.
#[derive(Debug, Clone)]
pub struct Prepared {
    pub runtime: Runtime,
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: Vec<(String, String)>,
    pub scrubber: Scrubber,
    pub timeout: Option<Duration>,
}

impl Prepared {
    pub fn command_line(&self) -> String {
        let quote = |s: &str| {
            if s.is_empty() || s.contains([' ', '"', '\'']) {
                format!("\"{}\"", s.replace('"', "\\\""))
            } else {
                s.to_string()
            }
        };
        let program = self
            .program
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        std::iter::once(program)
            .chain(self.args.iter().map(|a| {
                // Show script paths by file name only.
                let p = Path::new(a);
                if p.is_absolute() && p.exists() {
                    p.file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_else(|| a.clone())
                } else {
                    a.clone()
                }
            }))
            .map(|a| quote(&a))
            .collect::<Vec<_>>()
            .join(" ")
    }
}

impl Runner {
    pub fn new(db: Db, secrets: Arc<dyn SecretStore>, log_dir: PathBuf) -> Self {
        Self {
            db,
            secrets,
            log_dir,
            runs: Arc::default(),
            path: Arc::default(),
        }
    }

    /// Reads the login PATH in the background, so the first run doesn't wait.
    pub fn warm_up(&self) {
        let path = Arc::clone(&self.path);
        std::thread::spawn(move || {
            path.get_or_init(login_path);
        });
    }

    pub fn secrets(&self) -> &Arc<dyn SecretStore> {
        &self.secrets
    }

    fn path_env(&self) -> &str {
        self.path.get_or_init(login_path)
    }

    pub fn active(&self) -> Vec<ActiveRun> {
        let mut v: Vec<ActiveRun> = self
            .runs
            .lock()
            .map(|m| {
                m.iter()
                    .map(|(id, r)| ActiveRun {
                        run_id: *id,
                        script_id: r.script_id,
                    })
                    .collect()
            })
            .unwrap_or_default();
        v.sort_by_key(|r| r.run_id);
        v
    }

    /// Starts a script. Returns the run id once the process is running;
    /// output and the exit follow through `sink`.
    pub fn start(
        &self,
        script_id: i64,
        values: HashMap<String, String>,
        sink: impl RunSink,
    ) -> AppResult<i64> {
        if self.active().iter().any(|r| r.script_id == script_id) {
            return Err(AppError::Conflict(
                "This script is running already. Stop it first.".into(),
            ));
        }
        let path_env = self.path_env().to_string();
        let secrets = Arc::clone(&self.secrets);
        let prepared = self
            .db
            .blocking(|c| prepare(c, secrets.as_ref(), script_id, &values, &path_env))?;
        std::fs::create_dir_all(&self.log_dir)?;

        let (run_id, log_path) = self.db.blocking(|c| {
            c.execute(
                "INSERT INTO script_runs (script_id, status, runtime) VALUES (?1, 'running', ?2)",
                params![script_id, prepared.runtime.as_str()],
            )?;
            let id = c.last_insert_rowid();
            let log = self.log_dir.join(format!("run-{id}.log"));
            c.execute(
                "UPDATE script_runs SET log_path = ?1 WHERE id = ?2",
                params![log.to_string_lossy(), id],
            )?;
            Ok((id, log))
        })?;

        let mut cmd = std::process::Command::new(&prepared.program);
        cmd.args(&prepared.args)
            .current_dir(&prepared.cwd)
            .envs(prepared.env.iter().map(|(k, v)| (k, v)))
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        let mut wrapped = CommandWrap::from(cmd);
        #[cfg(unix)]
        wrapped.wrap(ProcessGroup::leader());
        #[cfg(windows)]
        {
            wrapped.wrap(JobObject);
            // CREATE_NO_WINDOW: no console flashes up.
            wrapped.wrap(CreationFlags(0x0800_0000));
        }
        let started = Instant::now();
        let mut child = match wrapped.spawn() {
            Ok(c) => c,
            Err(e) => {
                let msg = format!("Couldn't start {}: {e}", prepared.program.display());
                self.finish(run_id, "error", None, 0, Some(&msg));
                return Err(AppError::Internal(msg));
            }
        };
        let stdout = child.stdout().take();
        let stderr = child.stderr().take();
        let running = Arc::new(Running {
            script_id,
            child: Mutex::new(child),
            stop: AtomicBool::new(false),
        });
        self.runs.lock()?.insert(run_id, Arc::clone(&running));

        let sink: Arc<dyn RunSink> = Arc::new(sink);
        let log = Arc::new(Mutex::new(std::fs::File::create(&log_path)?));
        let command_line = prepared.command_line();
        if let Ok(mut f) = log.lock() {
            let _ = writeln!(f, "$ {command_line}");
        }
        sink.send(RunEvent::Started {
            run_id,
            script_id,
            runtime: prepared.runtime,
            command_line,
        });

        // Readers: one thread per stream; each says when it's done.
        let (done_tx, done_rx) = mpsc::channel::<()>();
        let mut readers = 0;
        for (stream, is_err) in [
            (stdout.map(|s| Box::new(s) as Box<dyn Read + Send>), false),
            (stderr.map(|s| Box::new(s) as Box<dyn Read + Send>), true),
        ] {
            let Some(stream) = stream else { continue };
            readers += 1;
            let sink = Arc::clone(&sink);
            let log = Arc::clone(&log);
            let scrubber = prepared.scrubber.clone();
            let done = done_tx.clone();
            std::thread::spawn(move || {
                pump(stream, is_err, &scrubber, sink.as_ref(), &log);
                let _ = done.send(());
            });
        }
        drop(done_tx);

        let this = self.clone();
        let timeout = prepared.timeout;
        std::thread::spawn(move || {
            let (status, code, message) = this.wait(&running, started, timeout);
            // The pipes close when the last process holding them ends. Wait a
            // little for the rest of the output, but not for ever.
            for _ in 0..readers {
                if done_rx.recv_timeout(Duration::from_secs(2)).is_err() {
                    break;
                }
            }
            let ms = started.elapsed().as_millis() as i64;
            if let Ok(mut f) = log.lock() {
                let _ = writeln!(
                    f,
                    "\n[{status}{}] {:.1} s",
                    code.map(|c| format!(", exit {c}")).unwrap_or_default(),
                    ms as f64 / 1000.0
                );
            }
            this.finish(run_id, &status, code, ms, message.as_deref());
            if let Ok(mut m) = this.runs.lock() {
                m.remove(&run_id);
            }
            sink.send(RunEvent::Exit {
                run_id,
                status,
                exit_code: code,
                duration_ms: ms,
                message,
            });
        });
        Ok(run_id)
    }

    /// Polls the process until it ends, a stop is asked for, or the timeout
    /// passes. Returns the status, exit code and a message.
    fn wait(
        &self,
        run: &Running,
        started: Instant,
        timeout: Option<Duration>,
    ) -> (String, Option<i64>, Option<String>) {
        let mut stopping: Option<(Instant, &'static str)> = None;
        loop {
            let waited = match run.child.lock() {
                Ok(mut c) => c.try_wait(),
                Err(_) => return ("error".into(), None, Some("Lost the process".into())),
            };
            match waited {
                Ok(Some(st)) => {
                    let code = st.code().map(i64::from);
                    return match stopping {
                        Some((_, why)) => (
                            why.into(),
                            code,
                            Some(if why == "timeout" {
                                "Stopped: it ran past the timeout".into()
                            } else {
                                "Stopped".into()
                            }),
                        ),
                        None if code == Some(0) => ("ok".into(), code, None),
                        None => ("failed".into(), code, signal_note(&st)),
                    };
                }
                Ok(None) => {}
                Err(e) => return ("error".into(), None, Some(e.to_string())),
            }
            match stopping {
                None => {
                    let why = if run.stop.load(Ordering::SeqCst) {
                        Some("stopped")
                    } else if timeout.is_some_and(|t| started.elapsed() > t) {
                        Some("timeout")
                    } else {
                        None
                    };
                    if let Some(why) = why {
                        terminate(run);
                        stopping = Some((Instant::now(), why));
                    }
                }
                Some((since, _)) if since.elapsed() > GRACE => {
                    if let Ok(mut c) = run.child.lock() {
                        let _ = c.start_kill();
                    }
                }
                Some(_) => {}
            }
            std::thread::sleep(Duration::from_millis(40));
        }
    }

    fn finish(&self, run_id: i64, status: &str, code: Option<i64>, ms: i64, message: Option<&str>) {
        let _ = self.db.blocking(|c| {
            c.execute(
                "UPDATE script_runs SET status = ?1, exit_code = ?2, duration_ms = ?3,
                        message = ?4, ended_at = datetime('now')
                  WHERE id = ?5",
                params![status, code, ms, message, run_id],
            )?;
            Ok(())
        });
    }

    /// Asks a run to stop. It ends with status `stopped`.
    pub fn stop(&self, run_id: i64) -> AppResult<()> {
        let run = self
            .runs
            .lock()?
            .get(&run_id)
            .cloned()
            .ok_or_else(|| AppError::NotFound("That run has already ended".into()))?;
        run.stop.store(true, Ordering::SeqCst);
        Ok(())
    }

    /// Stops everything, for when the app quits.
    pub fn stop_all(&self) {
        if let Ok(m) = self.runs.lock() {
            for r in m.values() {
                if let Ok(mut c) = r.child.lock() {
                    let _ = c.start_kill();
                }
            }
        }
    }
}

/// SIGTERM to the whole group on Unix, so scripts can clean up; the Job
/// Object ends everything at once on Windows.
fn terminate(run: &Running) {
    if let Ok(mut c) = run.child.lock() {
        #[cfg(unix)]
        {
            if c.signal(15).is_err() {
                let _ = c.start_kill();
            }
        }
        #[cfg(not(unix))]
        {
            let _ = c.start_kill();
        }
    }
}

#[cfg(unix)]
fn signal_note(st: &std::process::ExitStatus) -> Option<String> {
    use std::os::unix::process::ExitStatusExt;
    st.signal().map(|s| format!("Ended by signal {s}"))
}

#[cfg(not(unix))]
fn signal_note(_: &std::process::ExitStatus) -> Option<String> {
    None
}

/// Reads a stream line by line (lossy UTF-8), masks secrets, and sends and
/// logs each line.
fn pump(
    stream: Box<dyn Read + Send>,
    is_err: bool,
    scrubber: &Scrubber,
    sink: &dyn RunSink,
    log: &Mutex<std::fs::File>,
) {
    let mut reader = BufReader::new(stream);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf) {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        while matches!(buf.last(), Some(b'\n' | b'\r')) {
            buf.pop();
        }
        buf.truncate(LINE_MAX);
        let text = scrubber.scrub(&String::from_utf8_lossy(&buf));
        if let Ok(mut f) = log.lock() {
            let _ = if is_err {
                writeln!(f, "[stderr] {text}")
            } else {
                writeln!(f, "{text}")
            };
        }
        sink.send(if is_err {
            RunEvent::Stderr { text }
        } else {
            RunEvent::Stdout { text }
        });
    }
}

// ---------------------------------------------------------------- preparing

pub fn timeout(conn: &Connection) -> AppResult<Option<Duration>> {
    let secs: Option<String> = rusqlite::OptionalExtension::optional(conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [SETTING_TIMEOUT],
        |r| r.get(0),
    ))?;
    let secs = secs
        .and_then(|s| s.trim().parse::<u64>().ok())
        .unwrap_or(DEFAULT_TIMEOUT_SECS);
    Ok((secs > 0).then(|| Duration::from_secs(secs)))
}

/// Works out what to run, with which environment. Reads secrets; touches no
/// process.
pub fn prepare(
    conn: &Connection,
    store: &dyn SecretStore,
    script_id: i64,
    values: &HashMap<String, String>,
    path_env: &str,
) -> AppResult<Prepared> {
    let script = super::get(conn, script_id)?;
    if let Some(why) = &script.unavailable_reason {
        return Err(AppError::Invalid(format!(
            "{} can't run: {why}",
            script.name
        )));
    }
    let ws_env = match script.workspace_id {
        Some(id) => crate::workspaces::get(conn, id)?.env,
        None => Vec::new(),
    };
    let mut env: Vec<(String, String)> = ws_env
        .iter()
        .map(|v| (v.key.clone(), v.value.clone()))
        .collect();
    let values: HashMap<String, &String> = values
        .iter()
        .map(|(k, v)| (k.trim().to_ascii_uppercase(), v))
        .collect();

    for p in &script.params {
        let value = values
            .get(&p.name)
            .map(|v| v.to_string())
            .or_else(|| {
                ws_env
                    .iter()
                    .find(|v| v.key.eq_ignore_ascii_case(&p.name))
                    .map(|v| v.value.clone())
            })
            .or_else(|| p.default.clone())
            .ok_or_else(|| {
                AppError::Invalid(format!(
                    "{} has no value. Type one, or add {} to the workspace Env.",
                    p.name, p.name
                ))
            })?;
        env.retain(|(k, _)| !k.eq_ignore_ascii_case(&p.name));
        env.push((p.name.clone(), value));
    }

    let mut secret_values = Vec::new();
    for name in &script.secrets {
        let value = store
            .get(&secrets::account(script.workspace_id, name))?
            .ok_or_else(|| {
                AppError::Invalid(format!(
                    "{name} isn't set. Set it on the script's page; it's kept in the system keychain."
                ))
            })?;
        env.retain(|(k, _)| !k.eq_ignore_ascii_case(name));
        env.push((name.clone(), value.clone()));
        secret_values.push(value);
    }

    // The script's own variables, for WSL to pass through.
    let script_vars: Vec<String> = env.iter().map(|(k, _)| k.clone()).collect();
    env.push(("PATH".into(), path_env.to_string()));
    // Python buffers output when it isn't a terminal; live output needs this.
    env.push(("PYTHONUNBUFFERED".into(), "1".into()));
    env.push(("PYTHONIOENCODING".into(), "utf-8".into()));

    let (program, args, cwd, runtime) = match (&script.command, script.variants.first()) {
        (Some(command), _) => {
            let (program, args) = interpreter(Runtime::Command, None, Some(command), path_env)?;
            (program, args, home_dir(), Runtime::Command)
        }
        (None, Some(v)) => {
            let file = PathBuf::from(&v.path);
            if !file.is_file() {
                return Err(AppError::NotFound(format!(
                    "{} isn't where Qorvii last saw it",
                    file.display()
                )));
            }
            let (program, args) = interpreter(v.runtime, Some(&file), None, path_env)?;
            let cwd = file
                .parent()
                .map(Path::to_path_buf)
                .unwrap_or_else(home_dir);
            (program, args, cwd, v.runtime)
        }
        (None, None) => return Err(AppError::NotFound("This script has no file".into())),
    };
    if runtime == Runtime::Shell && Platform::current() == Platform::Windows {
        // Git Bash's login profile would otherwise start in the home folder.
        env.push(("CHERE_INVOKING".into(), "1".into()));
        let is_wsl = program
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("wsl.exe"));
        if is_wsl {
            let existing = std::env::var("WSLENV").ok();
            env.push(("WSLENV".into(), wslenv(&script_vars, existing.as_deref())));
        }
    }
    Ok(Prepared {
        runtime,
        program,
        args,
        cwd,
        env,
        scrubber: Scrubber::new(secret_values),
        timeout: timeout(conn)?,
    })
}

fn home_dir() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

/// The program and arguments for a runtime on this computer.
pub fn interpreter(
    runtime: Runtime,
    file: Option<&Path>,
    command: Option<&str>,
    path_env: &str,
) -> AppResult<(PathBuf, Vec<String>)> {
    let file_arg = || {
        file.map(|f| f.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    let missing = |what: &str, how: &str| {
        AppError::Invalid(format!(
            "{what} isn't installed, or isn't on your PATH. {how}"
        ))
    };
    let on = Platform::current();
    match (runtime, on) {
        (Runtime::Python, Platform::Mac) => which("python3", path_env)
            .map(|p| (p, vec![file_arg()]))
            .ok_or_else(|| {
                missing(
                    "Python 3",
                    "Install it from python.org, or with Homebrew: brew install python",
                )
            }),
        (Runtime::Python, Platform::Windows) => {
            if let Some(py) = which("py", path_env) {
                return Ok((py, vec!["-3".into(), file_arg()]));
            }
            which("python", path_env)
                .map(|p| (p, vec![file_arg()]))
                .ok_or_else(|| {
                    missing(
                        "Python 3",
                        "Install it from python.org and tick “Add python.exe to PATH”.",
                    )
                })
        }
        (Runtime::Node, _) => which("node", path_env)
            .map(|p| (p, vec![file_arg()]))
            .ok_or_else(|| {
                missing(
                    "Node.js",
                    if on == Platform::Mac {
                        "Install it from nodejs.org, or with Homebrew: brew install node"
                    } else {
                        "Install it from nodejs.org."
                    },
                )
            }),
        (Runtime::Shell, Platform::Mac) => Ok((zsh(path_env)?, vec!["-l".into(), file_arg()])),
        (Runtime::Shell, Platform::Windows) => {
            let file = file.unwrap_or(Path::new(""));
            match windows_bash(path_env) {
                Some(WindowsBash::Git(bash)) => Ok((bash, vec!["-l".into(), git_bash_path(file)])),
                Some(WindowsBash::Wsl(wsl)) => Ok((
                    wsl,
                    vec!["-e".into(), "bash".into(), "-l".into(), wsl_path(file)?],
                )),
                None => Err(missing(
                    "Bash",
                    "Install Git for Windows (git-scm.com), which brings Git Bash, or turn on WSL with: wsl --install",
                )),
            }
        }
        (Runtime::Powershell, Platform::Mac) => which("pwsh", path_env)
            .map(|p| (p, vec!["-NoProfile".into(), "-File".into(), file_arg()]))
            .ok_or_else(|| {
                missing(
                    "PowerShell 7 (pwsh)",
                    "Install it with Homebrew: brew install powershell",
                )
            }),
        (Runtime::Powershell, Platform::Windows) => {
            let ps = windows_powershell(path_env)?;
            Ok((
                ps,
                vec![
                    "-NoProfile".into(),
                    "-ExecutionPolicy".into(),
                    "Bypass".into(),
                    "-File".into(),
                    file_arg(),
                ],
            ))
        }
        (Runtime::Command, Platform::Mac) => Ok((
            zsh(path_env)?,
            vec!["-l".into(), "-c".into(), command.unwrap_or_default().into()],
        )),
        (Runtime::Command, Platform::Windows) => Ok((
            windows_powershell(path_env)?,
            vec![
                "-NoProfile".into(),
                "-ExecutionPolicy".into(),
                "Bypass".into(),
                "-Command".into(),
                command.unwrap_or_default().into(),
            ],
        )),
    }
}

fn zsh(path_env: &str) -> AppResult<PathBuf> {
    let z = PathBuf::from("/bin/zsh");
    if z.is_file() {
        return Ok(z);
    }
    // Linux, for development.
    which("zsh", path_env)
        .or_else(|| which("bash", path_env))
        .ok_or_else(|| AppError::Invalid("zsh isn't installed".into()))
}

/// What runs `.sh` on Windows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WindowsBash {
    /// Git for Windows' `bash.exe`.
    Git(PathBuf),
    /// `wsl.exe`, which runs bash in the default Linux distribution.
    Wsl(PathBuf),
}

/// Git Bash first, then WSL. `System32\bash.exe` is WSL's old launcher, so
/// Git's bash is looked for where Git puts it, not on PATH.
fn windows_bash(path_env: &str) -> Option<WindowsBash> {
    let env_dir = |k: &str| std::env::var_os(k).map(PathBuf::from);
    // git.exe sits in <Git>\cmd or <Git>\bin; bash.exe in <Git>\bin.
    let next_to_git = which("git", path_env)
        .and_then(|g| g.parent()?.parent().map(|d| d.join("bin").join("bash.exe")));
    let installed = ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"]
        .iter()
        .filter_map(|k| env_dir(k).map(|d| d.join("Git").join("bin").join("bash.exe")))
        .chain(
            env_dir("LOCALAPPDATA")
                .map(|d| d.join("Programs").join("Git").join("bin").join("bash.exe")),
        );
    if let Some(bash) = next_to_git
        .into_iter()
        .chain(installed)
        .find(|p| p.is_file())
    {
        return Some(WindowsBash::Git(bash));
    }
    let wsl = env_dir("SystemRoot")?.join("System32").join("wsl.exe");
    wsl.is_file().then_some(WindowsBash::Wsl(wsl))
}

/// Git Bash takes Windows paths with forward slashes: `C:/Users/me/x.sh`.
pub fn git_bash_path(file: &Path) -> String {
    file.to_string_lossy().replace('\\', "/")
}

/// A Windows path as WSL sees it: `C:\Users\me\x.sh` is `/mnt/c/Users/me/x.sh`.
pub fn wsl_path(file: &Path) -> AppResult<String> {
    let s = file.to_string_lossy().replace('\\', "/");
    let mut chars = s.chars();
    match (chars.next(), chars.next()) {
        (Some(drive), Some(':')) if drive.is_ascii_alphabetic() => {
            Ok(format!("/mnt/{}{}", drive.to_ascii_lowercase(), &s[2..]))
        }
        _ => Err(AppError::Invalid(format!(
            "WSL can only run a script on a drive like C:, not {}. Install Git for Windows to run it with Git Bash.",
            file.display()
        ))),
    }
}

/// `WSLENV` that hands these variables to WSL, added to what was there.
pub fn wslenv(names: &[String], existing: Option<&str>) -> String {
    let mut parts: Vec<String> = existing
        .unwrap_or("")
        .split(':')
        .filter(|p| !p.is_empty())
        .map(str::to_string)
        .collect();
    for n in names {
        let have = parts.iter().any(|p| {
            p.split('/')
                .next()
                .is_some_and(|k| k.eq_ignore_ascii_case(n))
        });
        if !have {
            // /u: from Windows into WSL only.
            parts.push(format!("{n}/u"));
        }
    }
    parts.join(":")
}

/// PowerShell 7 when it's there, Windows PowerShell 5.1 otherwise.
fn windows_powershell(path_env: &str) -> AppResult<PathBuf> {
    which("pwsh", path_env)
        .or_else(|| which("powershell", path_env))
        .or_else(|| {
            let sys = std::env::var_os("SystemRoot").map(PathBuf::from)?;
            let p = sys.join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
            p.is_file().then_some(p)
        })
        .ok_or_else(|| AppError::Invalid("PowerShell isn't installed".into()))
}

/// Finds a program on a PATH string. On Windows, tries PATHEXT extensions
/// and skips the Microsoft Store's `python.exe` stand-ins.
pub fn which(name: &str, path_env: &str) -> Option<PathBuf> {
    let exts: Vec<String> = if cfg!(windows) {
        std::env::var("PATHEXT")
            .unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into())
            .split(';')
            .filter(|e| !e.is_empty())
            .map(|e| e.to_ascii_lowercase())
            .collect()
    } else {
        vec![String::new()]
    };
    for dir in std::env::split_paths(path_env) {
        if cfg!(windows) && dir.to_string_lossy().contains("WindowsApps") {
            continue;
        }
        for ext in &exts {
            let p = dir.join(format!("{name}{ext}"));
            if is_executable(&p) {
                return Some(p);
            }
        }
    }
    None
}

#[cfg(unix)]
fn is_executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(p: &Path) -> bool {
    p.is_file()
}

/// The PATH a login shell sets up (macOS), or this process's PATH.
pub fn login_path() -> String {
    let current = std::env::var("PATH").unwrap_or_default();
    if cfg!(windows) {
        return current;
    }
    const MARK: &str = "__QORVII_PATH__";
    let read = || -> Option<String> {
        let mut child = std::process::Command::new(zsh(&current).ok()?)
            .args(["-l", "-c", &format!("printf '\\n{MARK}%s' \"$PATH\"")])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .spawn()
            .ok()?;
        let start = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if start.elapsed() < Duration::from_secs(5) => {
                    std::thread::sleep(Duration::from_millis(20))
                }
                _ => {
                    let _ = child.kill();
                    return None;
                }
            }
        }
        let mut out = String::new();
        child.stdout.take()?.read_to_string(&mut out).ok()?;
        let path = out.rsplit_once(MARK)?.1.trim().to_string();
        (!path.is_empty()).then_some(path)
    };
    let mut path = read().unwrap_or(current);
    // Where Homebrew puts things, in case a profile doesn't add them.
    for extra in ["/opt/homebrew/bin", "/usr/local/bin"] {
        if !path.split(':').any(|p| p == extra) && Path::new(extra).is_dir() {
            path.push(':');
            path.push_str(extra);
        }
    }
    path
}

/// Runs left `running` by a crash or a quit become `error`.
pub fn mark_interrupted(conn: &Connection) -> AppResult<usize> {
    Ok(conn.execute(
        "UPDATE script_runs SET status = 'error', ended_at = coalesce(ended_at, datetime('now')),
                message = 'Qorvii closed while it ran'
          WHERE status = 'running'",
        [],
    )?)
}

/// A run's saved output, newest runs' logs only. `[stderr] ` marks stderr.
pub fn read_log(conn: &Connection, run_id: i64) -> AppResult<String> {
    let path: Option<String> = rusqlite::OptionalExtension::optional(conn.query_row(
        "SELECT log_path FROM script_runs WHERE id = ?1",
        [run_id],
        |r| r.get(0),
    ))?
    .ok_or_else(|| AppError::NotFound(format!("Run {run_id} not found")))?;
    let Some(path) = path else {
        return Ok(String::new());
    };
    let mut text = String::new();
    std::fs::File::open(&path)
        .map_err(|_| AppError::NotFound("This run's log was removed".into()))?
        .take(2 * 1024 * 1024)
        .read_to_string(&mut text)
        .or_else(|_| Ok::<_, AppError>(0))?;
    Ok(text)
}
