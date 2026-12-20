import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { open, save } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { api, type BackupInfo } from "../lib/api";
import { toIsoDate } from "../lib/dates";
import { plural } from "../lib/format";
import { toast } from "../lib/toast";
import { Modal } from "./Modal";

import { t } from "../i18n";

/**
 * A copy of everything Qorvii keeps, as one file the person chooses where to
 * put, and the way back from it. Sync carries workspaces, tasks and notes
 * between devices; a backup also holds folders, tags, pins, rules and settings.
 */
export function BackupCard() {
  const [restoring, setRestoring] = useState<{
    path: string;
    info: BackupInfo;
  } | null>(null);

  const backup = useMutation({
    mutationFn: async () => {
      const path = await save({
        defaultPath: `Qorvii backup ${toIsoDate(new Date())}.db`,
        filters: [{ name: t("Qorvii backup"), extensions: ["db"] }],
      });
      if (!path) return null;
      await api.dbBackup(path);
      return path;
    },
    onSuccess: (path) => {
      if (path) toast(t("Backup saved to {path}", { path }));
    },
    onError: (e: Error) => toast(e.message, { error: true }),
  });

  /** Picks a file and checks it, so the person sees what is in it before choosing. */
  const pick = useMutation({
    mutationFn: async () => {
      const path = await open({
        multiple: false,
        directory: false,
        filters: [{ name: t("Qorvii backup"), extensions: ["db"] }],
      });
      if (!path || Array.isArray(path)) return null;
      return { path, info: await api.dbBackupInspect(path) };
    },
    onSuccess: (r) => {
      if (r) setRestoring(r);
    },
    onError: (e: Error) => toast(e.message, { error: true }),
  });

  return (
    <section className="card">
      <h2>{t("Backup")}</h2>
      <p className="card-intro">
        {t(
          "Save a copy of everything Qorvii keeps on this computer: workspaces, tasks, notes, folders, tags, pins, rules and settings. It is one file you can keep anywhere.",
        )}
      </p>
      <p className="card-intro muted">
        {t(
          "Secrets are not in it, because they stay in the system Keychain: enter them again after restoring.",
        )}
      </p>
      <div className="settings-row">
        <button
          className="btn primary"
          onClick={() => backup.mutate()}
          disabled={backup.isPending}
        >
          {backup.isPending ? t("Saving…") : t("Back up now…")}
        </button>
        <button
          className="btn"
          onClick={() => pick.mutate()}
          disabled={pick.isPending}
        >
          {t("Restore from a backup…")}
        </button>
      </div>
      {restoring && (
        <RestoreDialog {...restoring} onClose={() => setRestoring(null)} />
      )}
    </section>
  );
}

function RestoreDialog({
  path,
  info,
  onClose,
}: {
  path: string;
  info: BackupInfo;
  onClose: () => void;
}) {
  const restore = useMutation({
    mutationFn: async () => {
      await api.dbRestoreStage(path);
      // The backup is applied when Qorvii opens, before anything reads its data.
      await relaunch();
    },
    onError: (e: Error) => toast(e.message, { error: true }),
  });
  return (
    <Modal
      title={t("Restore this backup?")}
      onClose={onClose}
      busy={restore.isPending}
    >
      <p className="dialog-text mono ellipsis" title={path}>
        {path}
      </p>
      <p className="dialog-text">
        {t("It holds {workspaces}, {tasks}, {notes} and {folders}.", {
          workspaces: plural(info.workspaces, "workspace"),
          tasks: plural(info.tasks, "task"),
          notes: plural(info.notes, "note"),
          folders: plural(info.folders, "folder"),
        })}
      </p>
      <p className="dialog-text">
        {t(
          "Everything in Qorvii now is replaced by it, and Qorvii restarts. What you have now is kept first, in a file named qorvii.before-restore.db next to the database, in case you change your mind. Your files on disk are not touched.",
        )}
      </p>
      <div className="dialog-actions">
        <button
          className="btn"
          onClick={onClose}
          disabled={restore.isPending}
          data-autofocus
        >
          {t("Cancel")}
        </button>
        <button
          className="btn danger"
          onClick={() => restore.mutate()}
          disabled={restore.isPending}
        >
          {restore.isPending ? t("Restoring…") : t("Replace and restart")}
        </button>
      </div>
    </Modal>
  );
}
