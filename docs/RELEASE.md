# Releasing Qorvii

## Every change

CI (`.github/workflows/ci.yml`) runs on `macos-latest` and `windows-latest` for each push to `main` and each pull request:

- typecheck, lint and build the frontend
- `cargo fmt --check`, clippy with warnings as errors, and the Rust tests
- `tauri build --no-bundle`, to catch build errors without making installers

To run the same checks locally:

```bash
npm run check
```

## A release

Push a new tag. The tag sets the app version, so there is nothing to bump by hand:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

Tags must look like `v1.2.3` (Windows installers accept only numbers). Each release needs a new, higher tag.

`.github/workflows/release.yml` then:

1. Creates a draft release named `Qorvii v0.2.0`, with notes listing the commits since the last release.
2. Writes the version from the tag into `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` (with `scripts/set-version.mjs`, which updates `app.config.json` and syncs the rest), and builds:
   - a `.dmg` and an `.app` for Apple silicon and for Intel Macs
   - an NSIS `.exe` (per-user install) and an `.msi` for Windows
3. Publishes the release as the latest, once every platform built. If any build fails, the release stays a draft and nobody sees it; fix the problem, delete the draft and the tag, then tag again.

People download the app from the repository's **Releases** page: `https://github.com/Yasser-Alnajjar/Qorvii/releases/latest`.

The version in the repository's files stays as it is; only the released app carries the tag's version.

## Common config

`app.config.json` is the one place for the app's name, version, identifier, description and author. `npm run sync-config` copies them into `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`; it also runs automatically before `dev`, `build` and `tauri`, and `npm run check` fails if the files are out of date. To bump the version by hand, edit `app.config.json` (or run `node scripts/set-version.mjs 0.2.0`). Don't edit those fields in the other three files.

You can also build installers locally:

```bash
npm run tauri build
```

## Automatic updates

The app checks `https://github.com/Yasser-Alnajjar/Qorvii/releases/latest/download/latest.json` about 10 seconds after it opens, and from **Settings → Updates**. When a newer version is there, the person chooses **Install and restart**. The release workflow builds the update bundles (`.app.tar.gz`, the NSIS `.exe`, the `.msi`), signs them, and uploads `latest.json` with each release.

- **Windows:** an app installed from the `.exe` updates with the `.exe`, per user, with no admin prompt. One installed from the `.msi` updates with the `.msi`, which is per machine and asks for admin.
- **Signing:** each update is checked against `plugins.updater.pubkey` in `tauri.conf.json`. The matching private key is in the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without them the release build fails. Keep a backup of the private key: if it's lost, installed copies can't take any more updates, and people have to download a new version by hand.

To make the key (once):

```bash
npm run tauri signer generate -- -w ~/.tauri/qorvii.key
gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/qorvii.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

Then put the contents of `~/.tauri/qorvii.key.pub` in `plugins.updater.pubkey`.

Only copies that already have the updater can update themselves. People on 1.7.2 or older need to install one version by hand.

## What needs your accounts (not done yet)

### macOS signing and notarization

Without signing, macOS Gatekeeper blocks the app on other Macs. Setup:

1. Join the Apple Developer Program.
2. Create a **Developer ID Application** certificate and export it as a `.p12`.
3. Add these repository secrets. The release workflow already passes them to `tauri-action`, which signs and notarizes when they're set:

| Secret | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | the `.p12`, base64-encoded (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | the `.p12` password |
| `APPLE_SIGNING_IDENTITY` | e.g. `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID` | your Apple ID email |
| `APPLE_PASSWORD` | an app-specific password from appleid.apple.com |
| `APPLE_TEAM_ID` | your 10-character team ID |

### Windows code signing (recommended)

Without signing, SmartScreen warns when the installer runs. Buy a code-signing certificate, or use Azure Trusted Signing. Then set `bundle.windows.certificateThumbprint`, or a `signCommand`, in `tauri.conf.json`, as the Tauri Windows signing guide describes.

### A full pass on Windows

CI runs the tests on Windows, but nobody has used the app on a real Windows machine yet. Before the first release, on a Windows 10/11 machine or VM:

- [ ] Install from the NSIS installer and the MSI; the app starts, and uninstall works.
- [ ] Add a folder, including one on a second drive. Files are indexed, and renames in Explorer are followed.
- [ ] Search with Ctrl+K, and with the global shortcut from another app.
- [ ] Open, reveal and copy paths. Open a folder from search.
- [ ] Scripts: a `.ps1` and a `.py` run, stream output, can be stopped (child processes too), and time out. Secrets are saved in Credential Manager and masked in output.
- [ ] Organize in a Managed folder, apply, then undo. The tree matches the original.
- [ ] Settings: the theme, accent, shortcut change, missing-file days and script time limit.

## Settings and where data lives

- **Database:** `qorvii.db` in the app data folder. On macOS that's `~/Library/Application Support/com.yasseralnajjar.qorvii/`, on Windows `%APPDATA%\com.yasseralnajjar.qorvii\`. Settings live in its `settings` table:
  - `missing_days`
  - `script_timeout_secs`
  - `global_shortcut`
  - `organize_template`
  - the ignore list
- **Script logs:** `logs/` next to the database.
- **Secrets:** in the system keychain (macOS Keychain, Windows Credential Manager), under the service `Qorvii`.
- **Theme and accent:** stored in the web view's local storage, so the first paint already uses them.
