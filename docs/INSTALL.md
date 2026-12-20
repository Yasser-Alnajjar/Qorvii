# Installing Qorvii

Download the latest installer from the [Releases page](https://github.com/Yasser-Alnajjar/Qorvii/releases/latest).

| System | File | Notes |
| --- | --- | --- |
| macOS (Apple silicon: M1 and later) | `Qorvii_<version>_aarch64.dmg` | See [macOS](#macos) below |
| Windows | `Qorvii_<version>_x64-setup.exe` or `.msi` | See [Windows](#windows) below |

Requirements: macOS 11 or later on Apple silicon, or Windows 10/11 (64-bit). Intel Macs are not supported yet.

## macOS

1. Open the `.dmg` and drag **Qorvii** into **Applications**.
2. Open Qorvii from Applications.

The app is **not notarized by Apple yet**, so the first launch is blocked with a message like *"Qorvii can't be opened because Apple cannot check it for malicious software"* or *"developer cannot be verified"*. This is expected. Use one of the options below, once.

### Option A: Open Anyway (no Terminal)

1. Try to open Qorvii and close the warning.
2. Go to **System Settings → Privacy & Security**.
3. Scroll to the **Security** section and click **Open Anyway** next to Qorvii.
4. Confirm with your password or Touch ID, then click **Open**.

(Right-click → **Open** on the app also works on older macOS versions.)

### Option B: Terminal

```bash
xattr -cr /Applications/Qorvii.app
```

This removes the "downloaded from the internet" flag. Then open the app normally.

### The app closes right after opening (or "is damaged")

macOS shows this for apps downloaded from the internet that aren't notarized. Run this once, then open the app again:

```bash
xattr -cr /Applications/Qorvii.app && codesign --force --deep -s - /Applications/Qorvii.app
```

Then open the app again, using Option A if the unknown-developer warning appears.

## Windows

1. Run the `.exe` (per-user install, no admin rights needed) or the `.msi`.
2. If **Windows SmartScreen** shows *"Windows protected your PC"*, click **More info → Run anyway**.

## Updating and uninstalling

- **Update:** Qorvii checks for updates when it starts and offers **Install and restart**. You can also check in **Settings → Updates**, or install a newer release over the old one by hand. Your data stays either way.
- **Back up:** in **Settings**, save a backup file of everything Qorvii keeps (workspaces, folders, tags, notes, tasks and settings). Use it to restore on this computer or move to a new one.
- **Uninstall (macOS):** drag Qorvii from Applications to the Bin.
- **Uninstall (Windows):** Settings → Apps → Qorvii → Uninstall.

Qorvii only stores metadata about your files; uninstalling never touches your files. Its own data stays in `~/Library/Application Support/com.yasseralnajjar.qorvii/` on macOS and `%APPDATA%\com.yasseralnajjar.qorvii\` on Windows; delete that folder to remove it completely.

## Problems

[Open an issue](https://github.com/Yasser-Alnajjar/Qorvii/issues) with your system, your Qorvii version (shown in **Settings**) and what happened.
