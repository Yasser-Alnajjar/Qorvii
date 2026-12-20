import type { RunStatus } from "./api";
import { t } from "../i18n";

/** Today as `YYYY-MM-DD` in local time, to compare with task due dates. */
export function todayKey(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const RUN_LABELS: Record<RunStatus, string> = {
  running: t("Running"),
  ok: t("Succeeded"),
  failed: t("Failed"),
  stopped: t("Stopped"),
  timeout: t("Timed out"),
  error: t("Error"),
  interrupted: t("Interrupted"),
};
