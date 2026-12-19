import { open } from "@tauri-apps/plugin-dialog";

import { t } from "../i18n";
/** The system folder picker. Null if the user cancels. */
export async function pickFolder(title = t("Add a folder to Qorvii")): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title });
  return typeof picked === "string" ? picked : null;
}
