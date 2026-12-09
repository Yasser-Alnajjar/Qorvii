# Installing Qorvii

Download the latest installer from the project's **Releases** page.

| System | File | Notes |
| --- | --- | --- |
| macOS (Apple silicon: M1 and later) | `Qorvii_<version>_aarch64.dmg` | See [macOS](#macos) below |
| Windows | `Qorvii_<version>_x64-setup.exe` or `.msi` | See [Windows](#windows) below |

Intel Macs are not built at the moment.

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

This happens with a build whose signature is incomplete. Install a newer release (v0.1.1 and later are signed correctly). To fix a copy you already installed, run:

```bash
xattr -cr /Applications/Qorvii.app && codesign --force --deep -s - /Applications/Qorvii.app
```

Then open the app again, using Option A if the unknown-developer warning appears.

## Windows

1. Run the `.exe` (per-user install, no admin rights needed) or the `.msi`.
2. If **Windows SmartScreen** shows *"Windows protected your PC"*, click **More info → Run anyway**.

## Updating and uninstalling

- **Update:** install the newer release over the old one. Your data stays.
- **Uninstall (macOS):** drag Qorvii from Applications to the Bin.
- **Uninstall (Windows):** Settings → Apps → Qorvii → Uninstall.

Qorvii only stores metadata about your files; uninstalling never touches your files.
