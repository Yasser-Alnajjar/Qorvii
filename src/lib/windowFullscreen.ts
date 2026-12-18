// The window itself going full screen, best effort: in a plain browser, or
// where the permission is missing, the app still hides its own chrome.

import { getCurrentWindow } from "@tauri-apps/api/window";

/** Goes full screen. Returns true if this call changed it, so only a state
 * we set gets undone (a window the user already made full screen stays). */
export async function enterWindowFullscreen(): Promise<boolean> {
  try {
    const win = getCurrentWindow();
    if (await win.isFullscreen()) return false;
    await win.setFullscreen(true);
    return true;
  } catch {
    return false;
  }
}

export async function leaveWindowFullscreen() {
  try {
    await getCurrentWindow().setFullscreen(false);
  } catch {
    /* nothing to undo */
  }
}
