//! `category_of(ext, name)`: which shelf a file belongs on, from its extension
//! and name only. Pure and deterministic: the database calls it for the
//! `files.category` column, and the Organizer reuses it for `{category}`.
//!
//! If the rules here change, add a migration that runs
//! `REINDEX files_by_category`, because SQLite keeps the computed values in
//! that index.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Category {
    Contracts,
    Finance,
    Documents,
    Images,
    Code,
    Archives,
    Media,
    Other,
}

impl Category {
    /// In the order the UI shows them.
    pub const ALL: [Category; 8] = [
        Category::Contracts,
        Category::Finance,
        Category::Documents,
        Category::Images,
        Category::Code,
        Category::Archives,
        Category::Media,
        Category::Other,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Category::Contracts => "contracts",
            Category::Finance => "finance",
            Category::Documents => "documents",
            Category::Images => "images",
            Category::Code => "code",
            Category::Archives => "archives",
            Category::Media => "media",
            Category::Other => "other",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|c| c.as_str() == s)
    }
}

const CODE: &[&str] = &[
    "py", "js", "mjs", "cjs", "ts", "tsx", "jsx", "sh", "bash", "zsh", "ps1", "psm1", "bat", "cmd",
    "rb", "go", "rs", "java", "kt", "swift", "c", "h", "cpp", "hpp", "cc", "cs", "php", "sql",
    "json", "yaml", "yml", "toml", "xml", "html", "css", "scss", "ipynb", "r", "lua", "pl", "dart",
    "vue", "svelte", "ini", "env", "gradle", "lock",
];
const ARCHIVES: &[&str] = &[
    "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "zst", "dmg", "iso", "pkg", "msi",
];
const IMAGES: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "svg", "ico", "raw",
    "cr2", "nef", "arw", "dng", "psd", "ai", "sketch", "fig",
];
const DOCUMENTS: &[&str] = &[
    "pdf", "doc", "docx", "odt", "rtf", "txt", "md", "pages", "xls", "xlsx", "xlsm", "ods", "csv",
    "tsv", "numbers", "ppt", "pptx", "odp", "key", "epub", "tex", "eml", "msg",
];
const MEDIA: &[&str] = &[
    "mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "mp4", "mov", "mkv", "avi", "webm", "m4v",
    "wmv",
];
/// Accounting exports are finance whatever they're called.
const FINANCE_EXT: &[&str] = &["qif", "ofx", "qfx", "qbo"];

/// A name word that starts with one of these makes a contract.
const CONTRACT_WORDS: &[&str] = &["contract", "agreement", "nda", "عقد", "العقد", "اتفاقية"];
/// A name word that starts with one of these makes a finance file.
const FINANCE_WORDS: &[&str] = &[
    "invoice",
    "receipt",
    "statement",
    "payroll",
    "salary",
    "salaries",
    "tax",
    "vat",
    "budget",
    "quotation",
    "expense",
    "bank",
    "فاتورة",
    "فواتير",
    "إيصال",
    "ايصال",
    "ميزانية",
    "رواتب",
];

pub fn category_of(ext: Option<&str>, name: &str) -> Category {
    let ext = ext.map(str::to_lowercase).unwrap_or_default();
    let ext = ext.as_str();
    // Code and archives keep their kind whatever they're named:
    // contract_parser.py is code, contracts-2024.zip an archive.
    if CODE.contains(&ext) {
        return Category::Code;
    }
    if ARCHIVES.contains(&ext) {
        return Category::Archives;
    }
    if FINANCE_EXT.contains(&ext) {
        return Category::Finance;
    }

    let words = words(name);
    let has = |list: &[&str]| words.iter().any(|w| list.iter().any(|k| w.starts_with(k)));
    // Only things a person would read: a song called "Bank Holiday" stays media.
    if DOCUMENTS.contains(&ext) || IMAGES.contains(&ext) {
        if has(CONTRACT_WORDS) {
            return Category::Contracts;
        }
        if has(FINANCE_WORDS) {
            return Category::Finance;
        }
    }
    if DOCUMENTS.contains(&ext) {
        Category::Documents
    } else if IMAGES.contains(&ext) {
        Category::Images
    } else if MEDIA.contains(&ext) {
        Category::Media
    } else {
        Category::Other
    }
}

/// Lower-case words of the name without its extension, split on anything that
/// isn't a letter or digit and on camelCase humps.
pub(crate) fn words(name: &str) -> Vec<String> {
    let stem = match name.rfind('.') {
        Some(i) if i > 0 => &name[..i],
        _ => name,
    };
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut prev_lower = false;
    for ch in stem.chars() {
        if !ch.is_alphanumeric() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
            prev_lower = false;
            continue;
        }
        if ch.is_uppercase() && prev_lower && !cur.is_empty() {
            out.push(std::mem::take(&mut cur));
        }
        prev_lower = ch.is_lowercase();
        cur.extend(ch.to_lowercase());
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Registers `category_of(ext, name)` on a connection. The `files.category`
/// column calls it, so every connection that reads or writes files needs it.
pub fn register(conn: &rusqlite::Connection) -> rusqlite::Result<()> {
    use rusqlite::functions::FunctionFlags;
    conn.create_scalar_function(
        "category_of",
        2,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| {
            let ext: Option<String> = ctx.get(0)?;
            let name: String = ctx.get::<Option<String>>(1)?.unwrap_or_default();
            Ok(category_of(ext.as_deref(), &name).as_str())
        },
    )
}

#[cfg(test)]
mod tests {
    use super::Category::*;
    use super::*;

    fn cat(name: &str) -> Category {
        let ext = name.rsplit_once('.').map(|(_, e)| e);
        category_of(ext, name)
    }

    #[test]
    fn by_extension() {
        assert_eq!(cat("API-Integration-Spec.docx"), Documents);
        assert_eq!(cat("Fleet-Routes-Q4.xlsx"), Documents);
        assert_eq!(cat("warehouse-floor-plan.png"), Images);
        assert_eq!(cat("deploy_staging.py"), Code);
        assert_eq!(cat("falcon-db-backup.sql"), Code);
        assert_eq!(cat("onboarding-2024.zip"), Archives);
        assert_eq!(cat("standup.mp4"), Media);
        assert_eq!(cat("README"), Other);
        assert_eq!(cat("mystery.xyz"), Other);
        assert_eq!(cat(".gitignore"), Other);
    }

    #[test]
    fn extension_case_does_not_matter() {
        assert_eq!(category_of(Some("PDF"), "Report.PDF"), Documents);
        assert_eq!(category_of(None, "Makefile"), Other);
    }

    #[test]
    fn contracts_by_name() {
        assert_eq!(cat("Service-Agreement-2026.pdf"), Contracts);
        assert_eq!(cat("contract_signed.pdf"), Contracts);
        assert_eq!(cat("Contracts 2025.docx"), Contracts);
        assert_eq!(cat("NDA - Orbit.pdf"), Contracts);
        assert_eq!(cat("scan-of-SignedContract.jpg"), Contracts);
        assert_eq!(cat("عقد ايجار.pdf"), Contracts);
        assert_eq!(cat("نسخة العقد.docx"), Contracts);
    }

    #[test]
    fn finance_by_name_or_extension() {
        assert_eq!(cat("Invoice-Nov-2026.pdf"), Finance);
        assert_eq!(cat("invoices_q3.xlsx"), Finance);
        assert_eq!(cat("Bank Statement March.pdf"), Finance);
        assert_eq!(cat("receipt.heic"), Finance);
        assert_eq!(cat("فاتورة نوفمبر.pdf"), Finance);
        assert_eq!(cat("export.qbo"), Finance);
    }

    #[test]
    fn kind_beats_name_for_code_archives_and_media() {
        assert_eq!(cat("contract_parser.py"), Code);
        assert_eq!(cat("invoice-service.ts"), Code);
        assert_eq!(cat("contracts-2024.zip"), Archives);
        assert_eq!(cat("Bank Holiday.mp3"), Media);
    }

    #[test]
    fn words_match_at_their_start_only() {
        // "syntax" holds "tax" but doesn't start with it.
        assert_eq!(cat("syntax-notes.md"), Documents);
        assert_eq!(
            words("myInvoice_2026-final.v2.pdf"),
            ["my", "invoice", "2026", "final", "v2"]
        );
    }

    #[test]
    fn round_trips_through_text() {
        for c in Category::ALL {
            assert_eq!(Category::parse(c.as_str()), Some(c));
        }
        assert_eq!(Category::parse("nope"), None);
    }

    #[test]
    fn works_inside_sqlite() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        register(&conn).unwrap();
        let got: String = conn
            .query_row("SELECT category_of('pdf', 'Invoice.pdf')", [], |r| r.get(0))
            .unwrap();
        assert_eq!(got, "finance");
        let got: String = conn
            .query_row("SELECT category_of(NULL, NULL)", [], |r| r.get(0))
            .unwrap();
        assert_eq!(got, "other");
    }
}
