import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { pickFolder } from "../lib/pickFolder";
import { plural, timeAgo } from "../lib/format";
import { notify } from "../lib/notifications";
import { toast } from "../lib/toast";

import { t } from "../i18n";

const KEY = ["sync"] as const;

/**
 * Sync between your own devices: pick a folder in a cloud you already use,
 * and pick the same folder on your other devices. No account, no server.
 */
export function SyncCard() {
  const qc = useQueryClient();
  // Refreshed now and then, so "Last synced" and errors stay current.
  const status = useQuery({ queryKey: KEY, queryFn: api.syncStatus, refetchInterval: 15_000 });
  const refreshAll = () => {
    void qc.invalidateQueries();
  };

  const setFolder = useMutation({
    mutationFn: api.syncSetFolder,
    onSuccess: (s) => {
      qc.setQueryData(KEY, s);
      refreshAll();
      toast(s.folder ? t("Sync is on") : t("Sync is off"));
    },
    onError: (e) => toast(e.message, { error: true }),
  });
  const now = useMutation({
    mutationFn: api.syncNow,
    onSuccess: (r) => {
      refreshAll();
      if (!r) return;
      if (r.applied > 0) {
        const text = t("{changes} from your other devices", { changes: plural(r.applied, "change") });
        toast(text);
        notify({ kind: "sync", title: text });
      } else toast(t("Up to date"));
    },
    onError: (e) => {
      void qc.invalidateQueries({ queryKey: KEY });
      toast(e.message, { error: true });
    },
  });

  async function choose() {
    const path = await pickFolder(t("Pick a folder in your cloud for Qorvii to sync through"));
    if (path) setFolder.mutate(path);
  }

  const s = status.data;
  const busy = setFolder.isPending || now.isPending;
  // SQLite's time has no zone; this one is UTC with one, so the date reads it right.
  const last = s?.last_at ? timeAgo(s.last_at.replace("T", " ").replace(/\.\d+Z$/, "")) : null;

  return (
    <section className="card">
      <h2>{t("Sync between your devices")}</h2>
      <p className="card-intro">
        {t("Pick a folder in a cloud you already use (iCloud Drive, Dropbox, OneDrive, Google Drive), then pick the same folder in Qorvii on your other devices. Workspaces, tasks and notes stay the same on all of them. Qorvii has no server and no account: only your cloud sees the files.")}
      </p>
      <p className="card-intro muted">
        {t("Not synced: workspace Env values and secrets, which stay on each device, and your folders, files and scripts, whose paths differ per device. When something changed on two devices, the later change wins.")}
      </p>
      {s?.folder ? (
        <>
          <div className="settings-row">
            <span className="settings-label">{t("Folder")}</span>
            <span className="mono ellipsis sync-folder" title={s.folder}>
              {s.folder}
            </span>
          </div>
          <div className="settings-row">
            <span className="settings-label">{t("This device")}</span>
            <span>{s.device_name}</span>
          </div>
          <div className="settings-row">
            <span className="settings-label">{t("Last synced")}</span>
            <span role="status">
              {last ?? t("Not yet")}
              {s.devices > 0 && ` · ${t("{devices} found", { devices: plural(s.devices, "other device") })}`}
            </span>
          </div>
          {s.error && (
            <p className="form-error" role="alert">
              {s.error}
            </p>
          )}
          <div className="settings-row">
            <button className="btn primary" onClick={() => now.mutate()} disabled={busy}>
              {now.isPending ? t("Syncing…") : t("Sync now")}
            </button>
            <button className="btn" onClick={() => void choose()} disabled={busy}>
              {t("Change folder")}
            </button>
            <button className="btn" onClick={() => setFolder.mutate(null)} disabled={busy}>
              {t("Stop syncing")}
            </button>
          </div>
        </>
      ) : (
        <>
          {status.isError && (
            <p className="form-error" role="alert">
              {status.error.message}
            </p>
          )}
          <div className="settings-row">
            <button className="btn primary" onClick={() => void choose()} disabled={busy || status.isPending}>
              {t("Choose a sync folder")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
