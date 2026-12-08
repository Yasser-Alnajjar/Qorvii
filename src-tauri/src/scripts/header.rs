//! Reads the metadata a script carries in its first comment lines:
//!
//! ```text
//! # @name: Deploy staging
//! # @workspace: company-x
//! # @param: host = staging.company-x.com
//! # @param: branch = main
//! # @secret: DEPLOY_TOKEN
//! # @confirm: true
//! # @platforms: mac, windows
//! ```
//!
//! Comments start with `#` or `//`. The header is the run of comment and
//! blank lines at the top of the file (after a `#!` line); the first line of
//! code ends it. A line that can't be read is skipped and noted in
//! `problems`, so one typo never hides the whole script.

use serde::{Deserialize, Serialize};

/// The most lines and bytes read looking for a header.
pub const MAX_LINES: usize = 80;
pub const MAX_BYTES: usize = 16 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Platform {
    Mac,
    Windows,
}

impl Platform {
    /// The computer this runs on. Linux, for development, counts as Mac.
    pub fn current() -> Self {
        if cfg!(windows) {
            Platform::Windows
        } else {
            Platform::Mac
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s.trim().to_lowercase().as_str() {
            "mac" | "macos" | "osx" | "darwin" => Some(Platform::Mac),
            "windows" | "win" | "win32" => Some(Platform::Windows),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Param {
    /// The environment variable it's sent as: upper case.
    pub name: String,
    pub default: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Header {
    pub name: Option<String>,
    pub workspace: Option<String>,
    pub params: Vec<Param>,
    /// Names of secrets, upper case.
    pub secrets: Vec<String>,
    pub confirm: bool,
    /// None when the header doesn't say; the runtime decides then.
    pub platforms: Option<Vec<Platform>>,
    /// Lines that couldn't be read, for the UI to show.
    pub problems: Vec<String>,
}

/// An environment variable name: letters, digits and `_`, not starting with
/// a digit. Returned upper case.
pub fn env_name(raw: &str) -> Option<String> {
    let s = raw.trim();
    let mut chars = s.chars();
    let first = chars.next()?;
    if !(first.is_ascii_alphabetic() || first == '_')
        || !chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
        || s.len() > 128
    {
        return None;
    }
    Some(s.to_ascii_uppercase())
}

/// The text after a comment marker, or None for a line of code.
fn comment_body(line: &str) -> Option<&str> {
    let t = line.trim_start();
    t.strip_prefix("//")
        .or_else(|| t.strip_prefix('#'))
        .map(str::trim)
}

fn truthy(v: &str) -> Option<bool> {
    match v.trim().to_lowercase().as_str() {
        "" | "true" | "yes" | "1" | "on" => Some(true),
        "false" | "no" | "0" | "off" => Some(false),
        _ => None,
    }
}

pub fn parse(text: &str) -> Header {
    let mut h = Header::default();
    let mut lines = text.lines().take(MAX_LINES).peekable();
    if lines.peek().is_some_and(|l| l.starts_with("#!")) {
        lines.next();
    }
    for (i, raw) in lines.enumerate() {
        let line = raw.trim_start_matches('\u{feff}');
        if line.trim().is_empty() {
            continue;
        }
        let Some(body) = comment_body(line) else {
            break;
        };
        let Some(rest) = body.strip_prefix('@') else {
            continue;
        };
        let (key, value) = match rest.split_once(':') {
            Some((k, v)) => (k.trim().to_lowercase(), v.trim()),
            None => (rest.trim().to_lowercase(), ""),
        };
        let at = format!("Line {}", i + 1);
        match key.as_str() {
            "name" => {
                if value.is_empty() {
                    h.problems.push(format!("{at}: @name needs a value"));
                } else if h.name.is_none() {
                    h.name = Some(value.chars().take(80).collect());
                }
            }
            "workspace" => {
                if value.is_empty() {
                    h.problems.push(format!("{at}: @workspace needs a value"));
                } else if h.workspace.is_none() {
                    h.workspace = Some(value.to_string());
                }
            }
            "param" => {
                let (name, default) = match value.split_once('=') {
                    Some((n, d)) => (n, Some(d.trim().to_string())),
                    None => (value, None),
                };
                match env_name(name) {
                    None => h.problems.push(format!(
                        "{at}: “{}” isn't a parameter name (letters, digits and _)",
                        name.trim()
                    )),
                    Some(n) if h.params.iter().any(|p| p.name == n) => {
                        h.problems.push(format!("{at}: {n} is listed twice"))
                    }
                    Some(n) if h.secrets.contains(&n) => {
                        h.problems.push(format!("{at}: {n} is already a secret"))
                    }
                    Some(name) => h.params.push(Param { name, default }),
                }
            }
            "secret" => match env_name(value) {
                None => h.problems.push(format!(
                    "{at}: “{value}” isn't a secret name (letters, digits and _)"
                )),
                Some(n) if h.secrets.contains(&n) || h.params.iter().any(|p| p.name == n) => {
                    h.problems.push(format!("{at}: {n} is listed twice"))
                }
                Some(n) => h.secrets.push(n),
            },
            "confirm" => match truthy(value) {
                Some(b) => h.confirm = b,
                None => h
                    .problems
                    .push(format!("{at}: @confirm is true or false, not “{value}”")),
            },
            "platforms" | "platform" => {
                let mut list = Vec::new();
                for part in value.split([',', ' ']).filter(|p| !p.trim().is_empty()) {
                    match Platform::parse(part) {
                        Some(p) if !list.contains(&p) => list.push(p),
                        Some(_) => {}
                        None => h.problems.push(format!(
                            "{at}: “{}” isn't a platform (mac or windows)",
                            part.trim()
                        )),
                    }
                }
                if list.is_empty() {
                    h.problems.push(format!("{at}: @platforms lists none"));
                } else {
                    h.platforms = Some(list);
                }
            }
            "" => {}
            other => h.problems.push(format!("{at}: unknown key @{other}")),
        }
    }
    h
}

/// Reads the start of a file and parses its header. Never reads more than
/// `MAX_BYTES`.
pub fn read(path: &std::path::Path) -> std::io::Result<Header> {
    use std::io::Read;
    let mut buf = Vec::with_capacity(4096);
    std::fs::File::open(path)?
        .take(MAX_BYTES as u64)
        .read_to_end(&mut buf)?;
    Ok(parse(&String::from_utf8_lossy(&buf)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_full_example() {
        let h = parse(
            "# @name: Deploy staging
# @workspace: company-x
# @param: host = staging.company-x.com
# @param: branch = main
# @secret: DEPLOY_TOKEN
# @confirm: true
# @platforms: mac, windows
import os
# @name: not header anymore
",
        );
        assert_eq!(h.name.as_deref(), Some("Deploy staging"));
        assert_eq!(h.workspace.as_deref(), Some("company-x"));
        assert_eq!(
            h.params,
            vec![
                Param {
                    name: "HOST".into(),
                    default: Some("staging.company-x.com".into())
                },
                Param {
                    name: "BRANCH".into(),
                    default: Some("main".into())
                },
            ]
        );
        assert_eq!(h.secrets, vec!["DEPLOY_TOKEN"]);
        assert!(h.confirm);
        assert_eq!(h.platforms, Some(vec![Platform::Mac, Platform::Windows]));
        assert!(h.problems.is_empty(), "{:?}", h.problems);
    }

    #[test]
    fn slashes_shebangs_and_blank_lines() {
        let h = parse(
            "#!/usr/bin/env node

// @name: Sync fleet data
//@param: since
//   @confirm
'use strict';
",
        );
        assert_eq!(h.name.as_deref(), Some("Sync fleet data"));
        assert_eq!(
            h.params,
            vec![Param {
                name: "SINCE".into(),
                default: None
            }]
        );
        assert!(h.confirm);
    }

    #[test]
    fn powershell_and_bom() {
        let h = parse(
            "\u{feff}# @name: Connect VPN\r\n# @platforms: windows\r\n# @param: vpn_name = Office\r\nWrite-Host hi\r\n",
        );
        assert_eq!(h.name.as_deref(), Some("Connect VPN"));
        assert_eq!(h.platforms, Some(vec![Platform::Windows]));
        assert_eq!(h.params[0].default.as_deref(), Some("Office"));
    }

    #[test]
    fn defaults_keep_their_text() {
        let h = parse("# @param: url = https://x.y/?a=b&c=d \n# @param: empty =\n");
        assert_eq!(h.params[0].default.as_deref(), Some("https://x.y/?a=b&c=d"));
        assert_eq!(h.params[1].default.as_deref(), Some(""));
    }

    #[test]
    fn no_header_is_fine() {
        assert_eq!(parse("print('hi')\n"), Header::default());
        assert_eq!(parse(""), Header::default());
        assert_eq!(parse("# just a comment\nx = 1"), Header::default());
    }

    #[test]
    fn malformed_lines_are_noted_and_skipped() {
        let h = parse(
            "# @name:
# @param: 1host = x
# @param: my-var
# @param: host
# @param: HOST = again
# @secret: bad name
# @secret: host
# @confirm: maybe
# @platforms: linux, mac
# @colour: red
# @workspace
# @name: Fine
",
        );
        assert_eq!(h.name.as_deref(), Some("Fine"));
        assert_eq!(h.params.len(), 1);
        assert_eq!(h.params[0].name, "HOST");
        assert!(h.secrets.is_empty());
        assert!(!h.confirm);
        assert_eq!(h.platforms, Some(vec![Platform::Mac]));
        assert_eq!(h.workspace, None);
        assert_eq!(h.problems.len(), 10, "{:#?}", h.problems);
        assert!(h.problems[0].starts_with("Line 1"));
    }

    #[test]
    fn keys_ignore_case_and_first_name_wins() {
        let h = parse("# @NAME: A\n# @Name: B\n# @Confirm: No\n# @PLATFORMS: Win\n");
        assert_eq!(h.name.as_deref(), Some("A"));
        assert!(!h.confirm);
        assert_eq!(h.platforms, Some(vec![Platform::Windows]));
    }

    #[test]
    fn env_names() {
        assert_eq!(env_name("host").as_deref(), Some("HOST"));
        assert_eq!(env_name(" _x1 ").as_deref(), Some("_X1"));
        assert_eq!(env_name("1x"), None);
        assert_eq!(env_name("a-b"), None);
        assert_eq!(env_name(""), None);
    }

    #[test]
    fn stops_after_max_lines() {
        let mut text = "#\n".repeat(MAX_LINES);
        text.push_str("# @name: Too far\n");
        assert_eq!(parse(&text).name, None);
    }
}
