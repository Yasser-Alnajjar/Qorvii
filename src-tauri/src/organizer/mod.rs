//! Organizer: plan -> preview -> apply -> undo, for roots in `managed` mode only.
//! Guarantees: no delete (trash at most), no overwrite, no cross-volume move,
//! skip files that changed after the plan was made.
//!
//! Phase 3. Not implemented yet.
