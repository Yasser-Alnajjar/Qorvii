//! Scripts: parses `# @name / @param / @secret / @confirm / @platforms` headers
//! and runs scripts with params passed as environment variables.
//!
//! Runtimes: Python and Node for cross-platform scripts; `.sh` via `zsh -l` on
//! macOS only; PowerShell 7 (`pwsh`), falling back to Windows PowerShell 5.1
//! (`powershell.exe`) on Windows. No Git Bash or WSL in the first release.
//!
//! Phase 2. Not implemented yet.
