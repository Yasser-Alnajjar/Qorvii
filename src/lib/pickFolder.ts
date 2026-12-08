import { open } from "@tauri-apps/plugin-dialog";

/** The system folder picker. Null if the user cancels. */
export async function pickFolder(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title: "Add a folder to Qorvii" });
  return typeof picked === "string" ? picked : null;
}
