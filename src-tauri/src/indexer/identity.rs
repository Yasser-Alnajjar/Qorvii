//! What identifies a file apart from its path.
//!
//! - `file_key`: `dev:inode` on Unix, the NTFS File ID on Windows. It stays
//!   the same when a file is renamed or moved on the same disk.
//! - `quick_hash`: blake3 of the size plus the first and last 64KB. A backup
//!   for files whose key changed, such as ones rewritten by a sync tool.
//!
//! Everything here only reads.

use std::fs::{File, Metadata};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::UNIX_EPOCH;

pub const HASH_CHUNK: u64 = 64 * 1024;

/// Modification time in milliseconds since the Unix epoch.
pub fn mtime_ms(meta: &Metadata) -> Option<i64> {
    let t = meta.modified().ok()?;
    match t.duration_since(UNIX_EPOCH) {
        Ok(d) => i64::try_from(d.as_millis()).ok(),
        Err(e) => i64::try_from(e.duration().as_millis()).ok().map(|v| -v),
    }
}

#[cfg(unix)]
pub fn file_key(_path: &Path, meta: &Metadata) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    Some(format!("{}:{}", meta.dev(), meta.ino()))
}

#[cfg(windows)]
pub fn file_key(path: &Path, _meta: &Metadata) -> Option<String> {
    match file_id::get_file_id(path).ok()? {
        file_id::FileId::LowRes {
            volume_serial_number,
            file_index,
        } => Some(format!("{volume_serial_number:x}:{file_index:x}")),
        file_id::FileId::HighRes {
            volume_serial_number,
            file_id,
        } => Some(format!("{volume_serial_number:x}:{file_id:x}")),
        file_id::FileId::Inode {
            device_id,
            inode_number,
        } => Some(format!("{device_id}:{inode_number}")),
    }
}

#[cfg(not(any(unix, windows)))]
pub fn file_key(_path: &Path, _meta: &Metadata) -> Option<String> {
    None
}

/// Which disk a folder lives on, to tell external disks apart.
#[cfg(unix)]
pub fn volume_id(path: &Path) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    std::fs::metadata(path).ok().map(|m| m.dev().to_string())
}

#[cfg(windows)]
pub fn volume_id(path: &Path) -> Option<String> {
    match file_id::get_file_id(path).ok()? {
        file_id::FileId::LowRes {
            volume_serial_number,
            ..
        } => Some(format!("{volume_serial_number:x}")),
        file_id::FileId::HighRes {
            volume_serial_number,
            ..
        } => Some(format!("{volume_serial_number:x}")),
        file_id::FileId::Inode { device_id, .. } => Some(device_id.to_string()),
    }
}

#[cfg(not(any(unix, windows)))]
pub fn volume_id(_path: &Path) -> Option<String> {
    None
}

/// blake3 over the size, then the first 64KB, then the last 64KB.
/// Files of 128KB or less are hashed whole, once.
pub fn quick_hash(path: &Path) -> std::io::Result<String> {
    let mut f = File::open(path)?;
    let size = f.metadata()?.len();
    let mut hasher = blake3::Hasher::new();
    hasher.update(&size.to_le_bytes());

    let mut buf = vec![0u8; HASH_CHUNK as usize];
    if size <= 2 * HASH_CHUNK {
        let mut rest = Vec::with_capacity(size as usize);
        f.read_to_end(&mut rest)?;
        hasher.update(&rest);
    } else {
        f.read_exact(&mut buf)?;
        hasher.update(&buf);
        f.seek(SeekFrom::Start(size - HASH_CHUNK))?;
        f.read_exact(&mut buf)?;
        hasher.update(&buf);
    }
    Ok(hasher.finalize().to_hex()[..32].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quick_hash_depends_on_head_tail_and_size() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("a");
        let b = dir.path().join("b");

        std::fs::write(&a, b"hello").unwrap();
        std::fs::write(&b, b"hello").unwrap();
        assert_eq!(quick_hash(&a).unwrap(), quick_hash(&b).unwrap());
        std::fs::write(&b, b"hellp").unwrap();
        assert_ne!(quick_hash(&a).unwrap(), quick_hash(&b).unwrap());

        // Large files: a change in the middle is not seen, one at the end is.
        let mut big = vec![7u8; 400 * 1024];
        std::fs::write(&a, &big).unwrap();
        let h = quick_hash(&a).unwrap();
        big[200 * 1024] = 8;
        std::fs::write(&a, &big).unwrap();
        assert_eq!(quick_hash(&a).unwrap(), h);
        *big.last_mut().unwrap() = 9;
        std::fs::write(&a, &big).unwrap();
        assert_ne!(quick_hash(&a).unwrap(), h);
    }

    #[test]
    fn file_key_survives_rename() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("a.txt");
        let b = dir.path().join("b.txt");
        std::fs::write(&a, b"x").unwrap();
        let k1 = file_key(&a, &std::fs::metadata(&a).unwrap());
        std::fs::rename(&a, &b).unwrap();
        let k2 = file_key(&b, &std::fs::metadata(&b).unwrap());
        assert!(k1.is_some());
        assert_eq!(k1, k2);
    }
}
