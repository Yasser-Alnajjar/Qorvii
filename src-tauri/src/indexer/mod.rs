//! Indexer: scans granted roots, watches them for changes, and tracks file
//! identity (inode / File ID + quick hash) so moved files keep their workspace
//! and tags. Read-only: it never modifies anything on disk.
//!
//! Phase 1. Not implemented yet.
