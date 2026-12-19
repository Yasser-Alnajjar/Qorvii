import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, Navigate, useNavigate, useParams } from "react-router";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import type { IndexStatus, Root, RootMode } from "../lib/api";
import {
  useRemoveRoot,
  useRescan,
  useRoot,
  useSetRootMode,
  useWorkspaces,
} from "../lib/queries";
import { isBusy, markQueued, useIndexStatus } from "../lib/indexer";
import { formatBytes, plural, timeAgo } from "../lib/format";
import { FolderIcon, FolderPlusIcon, RefreshIcon, RevealIcon, SparkleIcon, UnplugIcon, XIcon } from "../components/icons";
import { IgnoreEditor } from "../components/IgnoreEditor";
import { OrganizeDialog } from "../components/organize/OrganizeDialog";
import { OrganizeHistory } from "../components/organize/OrganizeHistory";
import { FilesView } from "../components/files/FilesView";
import { useFileMenu } from "../components/files/useFileMenu";
import { Modal } from "../components/Modal";
import { toast } from "../lib/toast";
import { useForgetMissing } from "../lib/files";
import { FolderWorkspaceDialog } from "../components/FolderWorkspaceDialog";

import { t } from "../i18n";
const TABS = ["files", "history", "index"] as const;
type Tab = (typeof TABS)[number];

const tabClass = ({ isActive }: { isActive: boolean }) => (isActive ? "tab active" : "tab");

export function FolderPage() {
  const params = useParams();
  const id = Number(params.id);
  const tab = params.tab as Tab | undefined;
  const { data: root, isPending, isError, error } = useRoot(id);

  if (tab !== undefined && !TABS.includes(tab)) {
    return <Navigate to={`/folders/${id}`} replace />;
  }
  if (isPending) return null;
  if (isError) return <Message title={t("Couldn't load this folder")}>{error.message}</Message>;
  if (!root) {
    return (
      <Message title={t("Folder not found")}>
        {t("It may have been removed.")}{" "} <Link to="/">{t("Go to Home")}</Link>
      </Message>
    );
  }
  return <FolderView key={root.id} root={root} tab={tab ?? "files"} />;
}

function FolderView({ root, tab }: { root: Root; tab: Tab }) {
  const status = useIndexStatus(root.id);
  const menu = useFileMenu();
  const base = `/folders/${root.id}`;
  const rescan = useRescan();
  const [removing, setRemoving] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [linking, setLinking] = useState(false);
  const linkedWs = useWorkspaces().data?.find((w) => w.id === root.workspace_id);
  const busy = isBusy(status);

  return (
    <>
      <header className="page-header tabbed">
        <div className="page-header-row">
          <div className="page-header-text">
            <h1>
              <FolderIcon size={22} className="folder-title-icon" />
              {root.name}
            </h1>
            <p className="mono folder-path" title={root.path}>
              {root.display_path}
            </p>
          </div>
          <button
            className="btn"
            onClick={() => setLinking(true)}
            title={
              linkedWs
                ? t("Linked to {name}. Change or unlink it.", { name: linkedWs.name })
                : t("Link this folder to a workspace: its files join it, now and later")
            }
          >
            {linkedWs ? (
              <>
                <span className="ws-dot" style={{ background: linkedWs.color ?? "var(--muted)" }} />
                {linkedWs.name}
              </>
            ) : (
              <>
                <FolderPlusIcon size={14} />
                {t("Link workspace")}</>
            )}
          </button>
          <button
            className="btn"
            onClick={() => revealItemInDir(root.path)}
            disabled={!root.online}
            title={t("Show this folder in your file manager")}
          >
            <RevealIcon size={14} />
            {t("Reveal")}</button>
          <button
            className="btn"
            onClick={() =>
              rescan.mutate(root.id, { onSuccess: () => markQueued(root.id) })
            }
            disabled={busy || rescan.isPending}
            title={t("Read the folder again from the start")}
          >
            <RefreshIcon size={14} />
            {t("Rescan")}</button>
          <button className="btn" onClick={() => setRemoving(true)}>
            <XIcon size={14} />
            {t("Remove")}{" "}</button>
          <button
            className="btn primary"
            onClick={() => setOrganizing(true)}
            disabled={root.mode !== "managed" || !root.online || busy}
            title={
              root.mode !== "managed"
                ? t("Organize moves files, so it works in Managed folders only. Switch under Index and mode.")
                : busy
                  ? t("Wait for the scan to finish")
                  : t("Plan where each file goes, then approve it")
            }
          >
            <SparkleIcon />
            {t("Organize")}</button>
        </div>
        <nav className="tabs" aria-label={t("Folder sections")}>
          <NavLink to={base} end className={tabClass}>
            {t("Files")}<span className="tab-count">{root.file_count.toLocaleString()}</span>
          </NavLink>
          <NavLink to={`${base}/history`} className={tabClass}>
            {t("History")}</NavLink>
          <NavLink to={`${base}/index`} className={tabClass}>
            {t("Index and mode")}</NavLink>
        </nav>
      </header>

      {rescan.error && (
        <p className="form-error page-error" role="alert">
          {rescan.error.message}
        </p>
      )}
      {tab === "files" ? (
        <div className="page-body fill">
          <BusyLine root={root} status={status} />
          <FilesView
            scope={{ root_id: root.id }}
            showWorkspace
            openMenu={menu.open}
            empty={
              isBusy(status)
                ? t("Files show up here as the scan finds them.")
                : t("No files here. Check the ignore list under Index and mode.")
            }
          />
          {menu.node}
        </div>
      ) : tab === "history" ? (
        <div className="page-body folder-body">
          <OrganizeHistory rootId={root.id} />
        </div>
      ) : (
        <div className="page-body folder-body">
          <StatusCard root={root} status={status} />
          <ModePicker root={root} />
          <IgnoreEditor />
        </div>
      )}

      {removing && <RemoveDialog root={root} onClose={() => setRemoving(false)} />}
      {linking && <FolderWorkspaceDialog root={root} onClose={() => setLinking(false)} />}
      {organizing && (
        <OrganizeDialog
          scope={{ root_id: root.id }}
          title={root.display_path}
          onClose={() => setOrganizing(false)}
        />
      )}
    </>
  );
}

/** A slim progress line over the files while a scan runs. */
function BusyLine({ root, status }: { root: Root; status: IndexStatus | undefined }) {
  if (!root.online || status?.state === "offline") {
    return (
      <p className="busy-line">
        <UnplugIcon size={14} />
        {t("Can't reach this folder right now. What Qorvii knows about it is kept.")}
      </p>
    );
  }
  if (!isBusy(status)) return null;
  return (
    <p className="busy-line" role="status">
      <span className="spinner" />
      {status!.state === "indexing"
        ? t("Indexing {done} of {total}…", { done: status!.done.toLocaleString(), total: plural(status!.total, "file") })
        : status!.state === "walking"
          ? t("Looking through the folder… {file} found", { file: plural(status!.found, "file") })
          : t("Waiting to scan…")}
    </p>
  );
}

function StatusCard({ root, status }: { root: Root; status: IndexStatus | undefined }) {
  const forget = useForgetMissing();
  const [confirming, setConfirming] = useState(false);
  const stats = (
    <dl className="folder-stats">
      <div>
        <dt>{t("Files")}</dt>
        <dd>{root.file_count.toLocaleString()}</dd>
      </div>
      <div>
        <dt>{t("Size")}</dt>
        <dd>{formatBytes(root.total_size)}</dd>
      </div>
      <div>
        <dt title={t("Files that were indexed and can't be found now. They're kept for 30 days in case they come back.")}>
          {t("Missing")}</dt>
        <dd>{root.missing_count.toLocaleString()}</dd>
      </div>
    </dl>
  );

  let line: React.ReactNode;
  if (status?.state === "walking") {
    line = <>{t("Looking through the folder… {file} found", { file: plural(status.found, "file") })}</>;
  } else if (status?.state === "indexing") {
    line = (
      <>
        {t("Indexing {done} of {total}…", { done: status.done.toLocaleString(), total: plural(status.total, "file") })}</>
    );
  } else if (status?.state === "queued") {
    line = t("Waiting to scan…");
  } else if (!root.online || status?.state === "offline") {
    line = (
      <span className="folder-offline">
        <UnplugIcon size={14} />
        {t("Can't reach this folder. If it's on an external disk, connect it. Everything indexed stays as it is, and Qorvii picks it up again when it's back.")}
      </span>
    );
  } else if (status?.state === "error") {
    line = <span className="err">{t("The last scan failed: {message}", { message: status.message ?? "" })}</span>;
  } else if (root.last_scan_at) {
    line = <>{t("Up to date · watching for changes · last full scan {when}", { when: timeAgo(root.last_scan_at) })}</>;
  } else {
    line = t("Not scanned yet");
  }

  const pct =
    status?.state === "indexing" && status.total > 0
      ? Math.round((status.done / status.total) * 100)
      : undefined;

  return (
    <section className="card" aria-label={t("Index status")}>
      {confirming && (
        <Modal title={t("Forget {files}?", { files: plural(root.missing_count, "missing file") })} onClose={() => setConfirming(false)}>
          <p className="dialog-text">
            {t("Qorvii drops them from this folder now, with their workspace, tags and pins, instead of keeping them in case they come back. Nothing on disk changes.")}</p>
          {forget.error && <p className="form-error">{forget.error.message}</p>}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setConfirming(false)} data-autofocus>
              {t("Cancel")}</button>
            <button
              className="btn danger"
              disabled={forget.isPending}
              onClick={() =>
                forget.mutate(root.id, {
                  onSuccess: (n) => {
                    toast(t("Forgot {files}", { files: plural(n, "file") }));
                    setConfirming(false);
                  },
                })
              }
            >
              {t("Forget")}</button>
          </div>
        </Modal>
      )}
      {stats}
      {root.missing_count > 0 && (
        <p className="folder-forget">
          <span className="muted">
            {t("{file} can’t be found. They are kept for a while in case they come back.", { file: plural(root.missing_count, "file") })}</span>
          <button className="btn" onClick={() => setConfirming(true)}>
            {t("Forget missing")}</button>
        </p>
      )}
      <p className="folder-status" role="status">
        {line}
      </p>
      {isBusy(status) && (
        <div
          className={pct === undefined ? "progress indeterminate" : "progress"}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={pct === undefined ? undefined : { width: `${pct}%` }} />
        </div>
      )}
    </section>
  );
}

const MODES: { value: RootMode; title: string; body: string }[] = [
  {
    value: "index_only",
    title: t("Index only"),
    body: t("Qorvii reads and watches this folder. Workspaces, tags and pins live in Qorvii only. Nothing on disk is ever changed."),
  },
  {
    value: "managed",
    title: t("Managed"),
    body: t("Everything in Index only, and Organize may move and rename files inside this folder, after you approve each plan. Every change is logged and can be undone."),
  },
];

function ModePicker({ root }: { root: Root }) {
  const setMode = useSetRootMode();
  const name = useId();
  return (
    <section className="card" aria-labelledby={`${name}-h`}>
      <h2 id={`${name}-h`}>{t("Mode")}</h2>
      <div className="mode-options" role="radiogroup" aria-labelledby={`${name}-h`}>
        {MODES.map((m) => (
          <label key={m.value} className="mode-option">
            <input
              type="radio"
              name={name}
              value={m.value}
              checked={root.mode === m.value}
              disabled={setMode.isPending}
              onChange={() => setMode.mutate({ id: root.id, mode: m.value })}
            />
            <span>
              <strong>{m.title}</strong>
              {m.value === "index_only" && <span className="default-tag">{t("Default")}</span>}
              <span className="mode-body">{m.body}</span>
            </span>
          </label>
        ))}
      </div>
      {setMode.error && (
        <p className="form-error" role="alert">
          {setMode.error.message}
        </p>
      )}
    </section>
  );
}

function RemoveDialog({ root, onClose }: { root: Root; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const remove = useRemoveRoot();
  const navigate = useNavigate();
  const id = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t("Remove {path}?", { path: root.display_path })}</h2>
      <p className="dialog-text">
        {t("Qorvii forgets this folder and what it knows about its {files}, such as workspace labels and tags. Nothing on disk is touched. You can add the folder again later.", { files: plural(root.file_count + root.missing_count, "file") })}
      </p>
      {remove.error && (
        <p className="form-error" role="alert">
          {remove.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose} autoFocus>
          {t("Cancel")}</button>
        <button
          type="button"
          className="btn danger"
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(root.id, {
              onSuccess: () => {
                onClose();
                navigate("/");
              },
            })
          }
        >
          {t("Remove folder")}</button>
      </div>
    </dialog>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="page-header">
        <h1>{title}</h1>
      </header>
      <div className="page-body">
        <div className="empty-state">{children}</div>
      </div>
    </>
  );
}
