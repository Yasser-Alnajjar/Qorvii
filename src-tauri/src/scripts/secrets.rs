//! Secret values live in the Keychain on macOS and the Credential Manager on
//! Windows, never in the database or a log. A secret belongs to a workspace
//! (or to no workspace), so every script of a workspace shares its
//! `DEPLOY_TOKEN`.
//!
//! Values reach a script only as environment variables while it runs, and
//! are scrubbed from its output and log as `•••`.

#[cfg(test)]
use std::collections::HashMap;
#[cfg(test)]
use std::sync::Mutex;

use crate::error::{AppError, AppResult};

pub const SERVICE: &str = "Qorvii";
pub const VALUE_MAX: usize = 16 * 1024;
pub const MASK: &str = "•••";

/// Where secrets are kept: the OS store in the app, memory in tests.
pub trait SecretStore: Send + Sync + 'static {
    fn get(&self, account: &str) -> AppResult<Option<String>>;
    fn set(&self, account: &str, value: &str) -> AppResult<()>;
    /// Removing one that isn't there is fine.
    fn delete(&self, account: &str) -> AppResult<()>;
}

/// The account name for a secret: `workspace/3/DEPLOY_TOKEN` or
/// `global/DEPLOY_TOKEN`.
pub fn account(workspace_id: Option<i64>, name: &str) -> String {
    match workspace_id {
        Some(id) => format!("workspace/{id}/{name}"),
        None => format!("global/{name}"),
    }
}

pub struct OsKeyring;

fn os_err(e: keyring::Error) -> AppError {
    AppError::Internal(format!("The system keychain refused: {e}"))
}

impl SecretStore for OsKeyring {
    fn get(&self, account: &str) -> AppResult<Option<String>> {
        let entry = keyring::Entry::new(SERVICE, account).map_err(os_err)?;
        match entry.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(os_err(e)),
        }
    }

    fn set(&self, account: &str, value: &str) -> AppResult<()> {
        keyring::Entry::new(SERVICE, account)
            .and_then(|e| e.set_password(value))
            .map_err(os_err)
    }

    fn delete(&self, account: &str) -> AppResult<()> {
        let entry = keyring::Entry::new(SERVICE, account).map_err(os_err)?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(os_err(e)),
        }
    }
}

/// For tests.
#[cfg(test)]
#[derive(Default)]
pub struct MemoryStore(Mutex<HashMap<String, String>>);

#[cfg(test)]
impl SecretStore for MemoryStore {
    fn get(&self, account: &str) -> AppResult<Option<String>> {
        Ok(self.0.lock()?.get(account).cloned())
    }

    fn set(&self, account: &str, value: &str) -> AppResult<()> {
        self.0.lock()?.insert(account.into(), value.into());
        Ok(())
    }

    fn delete(&self, account: &str) -> AppResult<()> {
        self.0.lock()?.remove(account);
        Ok(())
    }
}

pub fn clean_value(raw: &str) -> AppResult<&str> {
    if raw.is_empty() {
        return Err(AppError::Invalid("A secret can't be empty".into()));
    }
    if raw.len() > VALUE_MAX {
        return Err(AppError::Invalid("That secret is too long".into()));
    }
    if raw.contains('\0') {
        return Err(AppError::Invalid(
            "A secret can't contain a null character".into(),
        ));
    }
    Ok(raw)
}

/// Replaces secret values in text with `•••`. Values shorter than 3
/// characters are left alone: masking every `a` would wreck the output.
#[derive(Debug, Clone, Default)]
pub struct Scrubber {
    values: Vec<String>,
}

impl Scrubber {
    pub fn new(values: impl IntoIterator<Item = String>) -> Self {
        let mut values: Vec<String> = values
            .into_iter()
            .filter(|v| v.chars().count() >= 3)
            .collect();
        // Longest first, so a value that contains another is masked whole.
        values.sort_by_key(|v| std::cmp::Reverse(v.len()));
        values.dedup();
        Self { values }
    }

    pub fn scrub(&self, text: &str) -> String {
        let mut out = text.to_string();
        for v in &self.values {
            if out.contains(v.as_str()) {
                out = out.replace(v.as_str(), MASK);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scrubs_values_longest_first() {
        let s = Scrubber::new(["tok".to_string(), "token-123".to_string(), "ab".to_string()]);
        assert_eq!(s.scrub("use token-123 and tok, ab"), "use ••• and •••, ab");
        assert_eq!(Scrubber::default().scrub("plain"), "plain");
    }

    #[test]
    fn accounts_and_memory_store() {
        assert_eq!(account(Some(3), "X"), "workspace/3/X");
        assert_eq!(account(None, "X"), "global/X");
        let m = MemoryStore::default();
        assert_eq!(m.get("a").unwrap(), None);
        m.set("a", "1").unwrap();
        assert_eq!(m.get("a").unwrap().as_deref(), Some("1"));
        m.delete("a").unwrap();
        m.delete("a").unwrap();
        assert_eq!(m.get("a").unwrap(), None);
    }

    #[test]
    fn values_are_checked() {
        assert!(clean_value("").is_err());
        assert!(clean_value("a\0b").is_err());
        assert!(clean_value(&"x".repeat(VALUE_MAX + 1)).is_err());
        assert_eq!(clean_value(" spaced ").unwrap(), " spaced ");
    }
}
