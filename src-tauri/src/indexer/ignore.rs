//! The ignore list, written like a `.gitignore` file and applied to every
//! added folder as if that file sat at the folder's top.
//!
//! - `node_modules` or `*.tmp`: anything with that name, at any depth.
//! - `/build`: only `build` right at the top of each folder.
//! - `docs/*.pdf`, `**/cache/**`: a slash anchors the pattern to the top.
//! - `logs/`: a trailing slash matches folders only.
//! - `!keep.tmp`: a later `!` line brings back what an earlier line ignored.
//! - `#` starts a comment; `\#` and `\!` match those characters.
//!
//! Matching ignores case, as Finder and Explorer do. An ignored folder is
//! skipped with everything in it.
//!
//! One addition to git's rules: a line that is a full path (`~/Work/old/` or
//! `/Users/me/Work/old.pdf`) means that one file or folder. Inside the added
//! folder that holds it, it becomes the matching `/…` line; other folders
//! skip it. A `/…` line that isn't inside an added folder or on disk stays a
//! git pattern, so `/build` keeps its git meaning.
//!
//! A workspace can have its own list too. It applies inside each folder
//! linked to the workspace, as if a `.gitignore` sat at that folder's top,
//! on top of the global list (like nested `.gitignore` files in git).

use std::path::{Path, PathBuf};

use ::ignore::gitignore::{Gitignore, GitignoreBuilder};
use rusqlite::{Connection, OptionalExtension};

use super::roots::{display_path, home_dir};
use super::scan::abs_path;
use crate::error::{AppError, AppResult};

const SETTINGS_KEY: &str = "ignore";
pub const PATTERN_MAX: usize = 200;
pub const PATTERNS_MAX: usize = 500;

pub const DEFAULTS: &[&str] = &[
    ".git",
    "node_modules",
    ".DS_Store",
    "Thumbs.db",
    "desktop.ini",
    "*.tmp",
    "*.temp",
    "*.swp",
    "*.crdownload",
    "*.part",
    "~$*",
    ".~lock.*",
];

#[derive(Debug, Clone)]
pub struct IgnoreList {
    patterns: Vec<String>,
    /// Workspace lists: each applies under one linked folder (a full path).
    scoped: Vec<(PathBuf, Vec<String>)>,
}

/// The list compiled for one folder.
pub struct Matcher {
    root: PathBuf,
    gi: Gitignore,
    /// Workspace lists for linked folders inside the root, each anchored there.
    scoped: Vec<(PathBuf, Gitignore)>,
}

impl Matcher {
    /// Whether the file or folder at `rel_path` (`/`-separated, under the
    /// root) is ignored, itself or through a folder it's in.
    pub fn is_ignored(&self, rel_path: &str, is_dir: bool) -> bool {
        if rel_path.is_empty() {
            return false;
        }
        let abs = abs_path(&self.root, rel_path);
        if self
            .gi
            .matched_path_or_any_parents(&abs, is_dir)
            .is_ignore()
        {
            return true;
        }
        // A linked folder's list covers what is inside it, not the folder itself.
        self.scoped.iter().any(|(dir, gi)| {
            abs != *dir
                && abs.starts_with(dir)
                && gi.matched_path_or_any_parents(&abs, is_dir).is_ignore()
        })
    }

    /// The same for an absolute path; paths outside the root aren't ignored.
    pub fn is_ignored_abs(&self, abs: &Path, is_dir: bool) -> bool {
        match super::scan::rel_path_of(&self.root, abs) {
            Some(rel) => self.is_ignored(&rel, is_dir),
            None => false,
        }
    }
}

/// `~/x` with the home folder filled in.
fn expand_home(line: &str) -> Option<String> {
    match line.strip_prefix('~') {
        Some(rest) if rest.starts_with('/') || rest.starts_with('\\') => {
            Some(format!("{}{rest}", home_dir()?.display()))
        }
        _ => None,
    }
}

/// The path a line names when read as a full path: `~/…`, a Windows drive
/// path, or a path from the disk's top. `explicit` is true for the first two,
/// which can't be git patterns.
fn as_path(line: &str) -> Option<(PathBuf, bool)> {
    let body = line.strip_prefix('!').unwrap_or(line);
    if let Some(p) = expand_home(body) {
        return Some((PathBuf::from(p), true));
    }
    let trimmed = body.trim_end_matches(['/', '\\']);
    let drive = body.as_bytes().get(1) == Some(&b':');
    let p = Path::new(trimmed);
    (drive || p.has_root()).then(|| (p.to_path_buf(), drive))
}

/// How one line reads inside `root`: a full path inside it becomes the
/// matching `/…` git line; a full path elsewhere is dropped; anything else,
/// `/build` included, is a git pattern as written.
fn line_for(line: &str, root: &Path) -> Option<String> {
    let Some((path, explicit)) = as_path(line) else {
        return Some(line.to_string());
    };
    if let Some(rel) = super::scan::rel_path_of(root, &path).filter(|r| !r.is_empty()) {
        let negate = line.starts_with('!');
        let dir_only = line.ends_with('/') || line.ends_with('\\');
        return Some(format!(
            "{}/{}{}",
            if negate { "!" } else { "" },
            escape(&rel),
            if dir_only { "/" } else { "" }
        ));
    }
    if explicit || path.exists() {
        None
    } else {
        Some(line.to_string())
    }
}

/// Escapes characters git patterns treat specially, so a path means itself.
fn escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if matches!(c, '*' | '?' | '[' | ']' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

impl IgnoreList {
    pub fn new(patterns: Vec<String>) -> Self {
        Self {
            patterns,
            scoped: Vec::new(),
        }
    }

    /// Adds a workspace's list for one linked folder, given by its full path.
    pub fn with_scoped(mut self, dir: PathBuf, patterns: Vec<String>) -> Self {
        if !patterns.is_empty() {
            self.scoped.push((dir, patterns));
        }
        self
    }

    pub fn defaults() -> Self {
        Self::new(DEFAULTS.iter().map(|s| s.to_string()).collect())
    }

    pub fn patterns(&self) -> &[String] {
        &self.patterns
    }

    /// The list compiled for one folder. Lines that don't compile are skipped;
    /// `clean` keeps them out of a saved list.
    pub fn matcher(&self, root: &Path) -> Matcher {
        let scoped = self
            .scoped
            .iter()
            .filter(|(dir, _)| dir.starts_with(root))
            .map(|(dir, lines)| (dir.clone(), compile(lines, dir)))
            .collect();
        Matcher {
            root: root.to_path_buf(),
            gi: compile(&self.patterns, root),
            scoped,
        }
    }
}

/// Lines compiled as a `.gitignore` sitting at `base`.
fn compile(lines: &[String], base: &Path) -> Gitignore {
    let mut b = GitignoreBuilder::new(base);
    b.case_insensitive(true).expect("case-insensitive globs");
    for line in lines {
        if let Some(line) = line_for(line, base) {
            let _ = b.add_line(None, &line);
        }
    }
    b.build().unwrap_or_else(|_| Gitignore::empty())
}

/// What indexing applies: the global list, plus each workspace's list under
/// every folder linked to it.
pub fn load_for_index(conn: &Connection) -> AppResult<IgnoreList> {
    let mut list = load(conn)?;
    let mut stmt = conn.prepare(
        "SELECT r.path, wf.rel_dir, w.ignore_json
           FROM workspace_folders wf
           JOIN roots r ON r.id = wf.root_id
           JOIN workspaces w ON w.id = wf.workspace_id
          WHERE w.ignore_json <> '[]'",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })?;
    for row in rows {
        let (root, rel_dir, json) = row?;
        let patterns: Vec<String> = serde_json::from_str(&json)
            .map_err(|e| AppError::Internal(format!("Workspace ignore list is unreadable: {e}")))?;
        list = list.with_scoped(abs_path(Path::new(&root), &rel_dir), patterns);
    }
    Ok(list)
}

pub fn load(conn: &Connection) -> AppResult<IgnoreList> {
    let json: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTINGS_KEY],
            |r| r.get(0),
        )
        .optional()?;
    match json {
        None => Ok(IgnoreList::defaults()),
        Some(json) => serde_json::from_str(&json)
            .map(IgnoreList::new)
            .map_err(|e| AppError::Internal(format!("Ignore list is unreadable: {e}"))),
    }
}

/// Trims each line (keeping a trailing slash), drops blank lines and exact
/// duplicates, and rejects lines git can't read.
pub fn clean(patterns: Vec<String>) -> AppResult<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for p in patterns {
        let p = p.trim().to_string();
        if p.is_empty() {
            continue;
        }
        if p.chars().count() > PATTERN_MAX {
            return Err(AppError::Invalid(format!(
                "Ignore lines can be at most {PATTERN_MAX} characters"
            )));
        }
        let body = p.trim_start_matches('!').trim_start_matches('/');
        if !body.is_empty() && body.chars().all(|c| c == '*' || c == '/') {
            return Err(AppError::Invalid(format!(
                "\"{p}\" would ignore everything"
            )));
        }
        if !matches!(as_path(&p), Some((_, true))) && !p.starts_with('#') {
            let mut b = GitignoreBuilder::new("/");
            b.add_line(None, &p)
                .map_err(|e| AppError::Invalid(format!("\"{p}\" isn't a valid pattern: {e}")))?;
        }
        if !out.contains(&p) {
            out.push(p);
        }
    }
    if out.len() > PATTERNS_MAX {
        return Err(AppError::Invalid(format!(
            "The ignore list can have at most {PATTERNS_MAX} lines"
        )));
    }
    Ok(out)
}

/// Adds a line for one file or folder by its full path, shown with `~` for
/// the home folder and a trailing `/` for a folder. A line already there is
/// left alone.
pub fn add_path(conn: &Connection, path: &Path, is_dir: bool) -> AppResult<IgnoreList> {
    if !path.is_absolute() {
        return Err(AppError::Invalid(format!(
            "{} isn't a full path",
            path.display()
        )));
    }
    let shown = display_path(&path.to_string_lossy());
    let line = if is_dir { format!("{shown}/") } else { shown };
    let mut patterns = load(conn)?.patterns;
    if !patterns.contains(&line) {
        patterns.push(line);
    }
    save(conn, patterns)
}

pub fn save(conn: &Connection, patterns: Vec<String>) -> AppResult<IgnoreList> {
    let patterns = clean(patterns)?;
    let json = serde_json::to_string(&patterns)
        .map_err(|e| AppError::Internal(format!("Ignore list: {e}")))?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [SETTINGS_KEY, &json],
    )?;
    Ok(IgnoreList::new(patterns))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn list(lines: &[&str]) -> IgnoreList {
        IgnoreList::new(clean(lines.iter().map(|s| s.to_string()).collect()).unwrap())
    }

    #[test]
    fn defaults_cover_the_usual_suspects() {
        let m = IgnoreList::defaults().matcher(Path::new("/w"));
        for name in [
            ".git",
            "node_modules",
            ".DS_Store",
            ".ds_store",
            "Thumbs.db",
            "a.tmp",
            "~$Report.docx",
            ".~lock.file.odt#",
            "x.crdownload",
        ] {
            assert!(m.is_ignored(name, false), "{name} should be ignored");
        }
        for name in ["git", "report.docx", "tmp", "notes.txt", "a.tmpl"] {
            assert!(!m.is_ignored(name, false), "{name} should not be ignored");
        }
        assert!(m.is_ignored("app/node_modules/react/index.js", false));
        assert!(m.is_ignored("repo/.git/HEAD", false));
        assert!(!m.is_ignored("docs/git-notes/readme.md", false));
    }

    #[test]
    fn git_rules() {
        let m = list(&[
            "# build output",
            "/build",
            "logs/",
            "docs/*.pdf",
            "**/cache/**",
            "*.log",
            "!keep.log",
        ])
        .matcher(Path::new("/w"));
        // Anchored to the top.
        assert!(m.is_ignored("build/out.bin", false));
        assert!(!m.is_ignored("src/build/out.bin", false));
        // Folders only.
        assert!(m.is_ignored("logs", true));
        assert!(m.is_ignored("a/logs/x.txt", false));
        assert!(!m.is_ignored("logs", false));
        // A slash in the middle anchors too.
        assert!(m.is_ignored("docs/a.pdf", false));
        assert!(!m.is_ignored("x/docs/a.pdf", false));
        assert!(m.is_ignored("a/b/cache/c/d.bin", false));
        // Negation and case.
        assert!(m.is_ignored("x/error.LOG", false));
        assert!(!m.is_ignored("x/keep.log", false));
        assert!(!m.is_ignored("# build output", false));
    }

    #[test]
    fn full_paths_ignore_one_place_in_one_folder() {
        let dir = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        std::fs::create_dir_all(root.join("Bulk/d0")).unwrap();
        let lines = vec![
            format!("{}/", root.join("Bulk").display()),
            root.join("notes.txt").display().to_string(),
        ];
        let m = IgnoreList::new(clean(lines).unwrap()).matcher(&root);
        assert!(m.is_ignored("Bulk", true));
        assert!(m.is_ignored("Bulk/d0/a.pdf", false));
        assert!(m.is_ignored("notes.txt", false));
        assert!(!m.is_ignored("Other/Bulk/a.pdf", false));
        assert!(!m.is_ignored("Bulk2/a.pdf", false));
        // Another folder doesn't see them at all.
        let other = tempfile::tempdir().unwrap();
        let m = IgnoreList::new(vec![root.join("notes.txt").display().to_string()])
            .matcher(other.path());
        assert!(!m.is_ignored("notes.txt", false));
    }

    #[test]
    fn tilde_lines_follow_home() {
        let Some(home) = home_dir() else { return };
        let m = list(&["~/Work/old/"]).matcher(&home.join("Work"));
        assert!(m.is_ignored("old/a.pdf", false));
        assert!(!m.is_ignored("new/old/a.pdf", false));
    }

    #[test]
    fn clean_trims_dedupes_and_rejects_bad_lines() {
        let out = clean(vec![" a ".into(), "".into(), "a".into(), "logs/".into()]).unwrap();
        assert_eq!(out, vec!["a", "logs/"]);
        for bad in ["*", "**", "/**", "!*", &"x".repeat(PATTERN_MAX + 1)] {
            assert!(clean(vec![bad.into()]).is_err(), "{bad} should be rejected");
        }
    }

    #[test]
    fn workspace_lists_apply_inside_their_linked_folder_only() {
        let m = IgnoreList::new(vec!["*.tmp".into()])
            .with_scoped(
                PathBuf::from("/w/client"),
                vec!["*.psd".into(), "/drafts".into()],
            )
            .with_scoped(PathBuf::from("/elsewhere"), vec!["*.pdf".into()])
            .matcher(Path::new("/w"));
        // The global list still applies everywhere.
        assert!(m.is_ignored("a.tmp", false));
        assert!(m.is_ignored("client/a.tmp", false));
        // The workspace list, inside the linked folder, at any depth.
        assert!(m.is_ignored("client/logo.PSD", false));
        assert!(m.is_ignored("client/art/logo.psd", false));
        assert!(!m.is_ignored("logo.psd", false));
        assert!(!m.is_ignored("other/logo.psd", false));
        // `/drafts` is anchored to the linked folder, not the added one.
        assert!(m.is_ignored("client/drafts/a.txt", false));
        assert!(!m.is_ignored("drafts/a.txt", false));
        assert!(!m.is_ignored("client/x/drafts/a.txt", false));
        // Never the linked folder itself; and another root's list stays out.
        assert!(!m.is_ignored("client", true));
        assert!(!m.is_ignored("a.pdf", false));
    }

    #[test]
    fn load_for_index_reads_workspace_lists_for_linked_folders() {
        let mut conn = Db::open_in_memory().unwrap().into_connection();
        let dir = tempfile::tempdir().unwrap();
        let root_dir = std::fs::canonicalize(dir.path()).unwrap();
        std::fs::create_dir_all(root_dir.join("client")).unwrap();
        let root = crate::indexer::roots::add(&mut conn, &root_dir.to_string_lossy()).unwrap();
        let ws = crate::workspaces::create(
            &mut conn,
            crate::workspaces::NewWorkspace {
                name: "Example Co".into(),
                color: None,
                env: vec![],
            },
        )
        .unwrap();
        crate::files::assign::assign_folder(&mut conn, root.id, "client", Some(ws.id)).unwrap();

        // No list yet: nothing extra is ignored.
        let m = load_for_index(&conn).unwrap().matcher(&root_dir);
        assert!(!m.is_ignored("client/a.psd", false));

        let saved =
            crate::workspaces::set_ignore(&conn, ws.id, vec![" *.psd ".into(), "*.psd".into()])
                .unwrap();
        assert_eq!(saved.ignore, ["*.psd"]);
        assert!(crate::workspaces::set_ignore(&conn, ws.id, vec!["*".into()]).is_err());
        assert_eq!(
            crate::workspaces::roots_to_rescan(&conn, ws.id).unwrap(),
            [root.id]
        );

        let m = load_for_index(&conn).unwrap().matcher(&root_dir);
        assert!(m.is_ignored("client/a.psd", false));
        assert!(!m.is_ignored("a.psd", false));
        // The global list alone doesn't carry it.
        assert!(
            !load(&conn)
                .unwrap()
                .matcher(&root_dir)
                .is_ignored("client/a.psd", false)
        );
    }

    #[test]
    fn save_add_path_and_load() {
        let conn = Db::open_in_memory().unwrap().into_connection();
        assert_eq!(load(&conn).unwrap().patterns().len(), DEFAULTS.len());
        save(&conn, vec!["build".into(), "*.log".into()]).unwrap();
        assert_eq!(load(&conn).unwrap().patterns(), ["build", "*.log"]);

        let dir = tempfile::tempdir().unwrap();
        add_path(&conn, &dir.path().join("Bulk"), true).unwrap();
        add_path(&conn, &dir.path().join("Bulk"), true).unwrap();
        let last = load(&conn).unwrap().patterns().last().unwrap().clone();
        assert!(last.ends_with("Bulk/"), "{last}");
        assert_eq!(load(&conn).unwrap().patterns().len(), 3);
        assert_eq!(
            add_path(&conn, Path::new("relative"), false)
                .unwrap_err()
                .kind(),
            "invalid"
        );
        save(&conn, vec![]).unwrap();
        assert!(load(&conn).unwrap().patterns().is_empty());
    }
}
