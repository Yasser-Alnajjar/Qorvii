// The per-file actions that need no dialog. Failures show as a toast.

import { api, type FileRow } from "./api";
import { toast } from "./toast";
import { dirOf } from "./files";

import { t } from "../i18n";
const isMac = navigator.userAgent.includes("Mac");
export const REVEAL_LABEL = isMac ? t("Reveal in Finder") : t("Show in Explorer");

export function fail(e: unknown) {
  toast(e instanceof Error ? e.message : String(e), { error: true });
}

export const openFile = (f: FileRow) => api.fileOpen(f.id).catch(fail);
export const revealFile = (f: FileRow) => api.fileReveal(f.id).catch(fail);
export const openTerminal = (f: FileRow) => api.fileOpenTerminal(f.id).catch(fail);
export const copyPath = (f: FileRow) =>
  navigator.clipboard.writeText(f.path).then(() => toast(t("Path copied")), fail);

export const copyName = (f: FileRow) =>
  navigator.clipboard.writeText(f.name).then(() => toast(t("Name copied")), fail);

/** Opens the folder the file is in. */
export const openFileFolder = (f: FileRow) => api.folderOpen(f.root_id, dirOf(f.rel_path)).catch(fail);
