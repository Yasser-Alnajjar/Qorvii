//! The ignore list: names that never enter the index.
//!
//! A pattern matches one path component (a file or folder name), compared
//! without regard to case. `*` matches any run of characters and `?` exactly
//! one. A matching folder is skipped with everything inside it.

use rusqlite::{Connection, OptionalExtension};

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
    lowered: Vec<Vec<char>>,
}

impl IgnoreList {
    pub fn new(patterns: Vec<String>) -> Self {
        let lowered = patterns
            .iter()
            .map(|p| p.to_lowercase().chars().collect())
            .collect();
        Self { patterns, lowered }
    }

    pub fn defaults() -> Self {
        Self::new(DEFAULTS.iter().map(|s| s.to_string()).collect())
    }

    pub fn patterns(&self) -> &[String] {
        &self.patterns
    }

    /// Whether a single file or folder name is ignored.
    pub fn matches_name(&self, name: &str) -> bool {
        let name: Vec<char> = name.to_lowercase().chars().collect();
        self.lowered.iter().any(|p| glob(p, &name))
    }

    /// Whether any component of a `/`-separated relative path is ignored.
    pub fn matches_rel_path(&self, rel_path: &str) -> bool {
        rel_path.split('/').any(|c| self.matches_name(c))
    }
}

/// `*` and `?` wildcards over chars, iterative with backtracking to the last star.
fn glob(p: &[char], s: &[char]) -> bool {
    let (mut pi, mut si) = (0, 0);
    let mut star: Option<(usize, usize)> = None;
    while si < s.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == s[si]) {
            pi += 1;
            si += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star = Some((pi, si));
            pi += 1;
        } else if let Some((sp, ss)) = star {
            pi = sp + 1;
            si = ss + 1;
            star = Some((sp, ss + 1));
        } else {
            return false;
        }
    }
    p[pi..].iter().all(|&c| c == '*')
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

/// Trims, drops blanks and duplicates (keeping the first), and validates.
pub fn clean(patterns: Vec<String>) -> AppResult<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for p in patterns {
        let p = p.trim().to_string();
        if p.is_empty() {
            continue;
        }
        if p.chars().count() > PATTERN_MAX {
            return Err(AppError::Invalid(format!(
                "Ignore patterns can be at most {PATTERN_MAX} characters"
            )));
        }
        if p.contains('/') || p.contains('\\') {
            return Err(AppError::Invalid(format!(
                "\"{p}\" has a slash. A pattern matches one file or folder name."
            )));
        }
        if p.chars().all(|c| c == '*') {
            return Err(AppError::Invalid(
                "\"*\" would ignore everything".to_string(),
            ));
        }
        if !out.iter().any(|q| q.eq_ignore_ascii_case(&p)) {
            out.push(p);
        }
    }
    if out.len() > PATTERNS_MAX {
        return Err(AppError::Invalid(format!(
            "The ignore list can have at most {PATTERNS_MAX} patterns"
        )));
    }
    Ok(out)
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

    #[test]
    fn defaults_cover_the_usual_suspects() {
        let l = IgnoreList::defaults();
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
            assert!(l.matches_name(name), "{name} should be ignored");
        }
        for name in ["git", "report.docx", "tmp", "notes.txt", "a.tmpl"] {
            assert!(!l.matches_name(name), "{name} should not be ignored");
        }
    }

    #[test]
    fn rel_path_checks_every_component() {
        let l = IgnoreList::defaults();
        assert!(l.matches_rel_path("app/node_modules/react/index.js"));
        assert!(l.matches_rel_path("repo/.git/HEAD"));
        assert!(!l.matches_rel_path("docs/git-notes/readme.md"));
    }

    #[test]
    fn glob_wildcards() {
        let m = |p: &str, s: &str| {
            glob(
                &p.chars().collect::<Vec<_>>(),
                &s.chars().collect::<Vec<_>>(),
            )
        };
        assert!(m("*", ""));
        assert!(m("a*b*c", "aXXbYYc"));
        assert!(m("a?c", "abc"));
        assert!(!m("a?c", "ac"));
        assert!(m("*.log", "x.y.log"));
        assert!(!m("*.log", "x.log.gz"));
        assert!(m("*a*a", "aaa"));
    }

    #[test]
    fn clean_trims_dedupes_and_rejects_bad_patterns() {
        let out = clean(vec![" a ".into(), "".into(), "A".into(), "b*".into()]).unwrap();
        assert_eq!(out, vec!["a", "b*"]);
        assert!(clean(vec!["a/b".into()]).is_err());
        assert!(clean(vec!["**".into()]).is_err());
    }

    #[test]
    fn save_and_load_round_trip() {
        let conn = Db::open_in_memory().unwrap().into_connection();
        assert_eq!(load(&conn).unwrap().patterns().len(), DEFAULTS.len());
        save(&conn, vec!["build".into(), "*.log".into()]).unwrap();
        assert_eq!(load(&conn).unwrap().patterns(), ["build", "*.log"]);
        save(&conn, vec![]).unwrap();
        assert!(load(&conn).unwrap().patterns().is_empty());
    }
}
