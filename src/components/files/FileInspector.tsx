import { useState } from "react";
import type { FileRow } from "../../lib/api";
import { CATEGORY_LABELS, FILE_STATE_LABELS, extBadge, fileState, useFreshFile, useSetPinned } from "../../lib/files";
import { REVEAL_LABEL, copyPath, fail, openFile, revealFile } from "../../lib/fileActions";
import { formatBytes, formatModified, missingFor } from "../../lib/format";
import { useWorkspaces } from "../../lib/queries";
import { PinIcon, XIcon } from "../icons";
import { AssignDialog } from "./AssignDialog";
import { TagsDialog } from "./TagsDialog";

import { t } from "../../i18n";
/**
 * Details and the common actions for the one file the user selected.
 * It only exists while a file is selected; the table never makes room for it.
 */
export function FileInspector({ file: selected, onClose }: { file: FileRow; onClose: () => void }) {
  const file = useFreshFile(selected);
  const workspaces = useWorkspaces().data;
  const pin = useSetPinned();
  const [dialog, setDialog] = useState<"assign" | "tags" | null>(null);

  const state = fileState(file);
  const there = state === "normal";
  const ws = file.workspace_id === null ? undefined : workspaces?.find((w) => w.id === file.workspace_id);

  return (
    <aside className="file-inspector" aria-label={t("Details of {name}", { name: file.name })}>
      <header className="fi-head">
        <span className="ext-badge mono">{extBadge(file)}</span>
        <h2 className="fi-name" title={file.name}>
          {file.name}
        </h2>
        <button className="icon-button" onClick={onClose} aria-label={t("Close details")} title={t("Close (Esc)")}>
          <XIcon size={15} />
        </button>
      </header>

      <div className="fi-status">
        <span className={`fi-state state-${state}`}>{FILE_STATE_LABELS[state]}</span>
        <span className="muted">
          {file.missing_since ? missingFor(file.missing_since) : `${formatBytes(file.size)} · ${formatModified(file.mtime)}`}
        </span>
      </div>

      <div className="fi-actions">
        <button className="btn" onClick={() => void openFile(file)} disabled={!there}>
          {t("Open")}</button>
        <button className="btn" onClick={() => void revealFile(file)} disabled={!there}>
          {REVEAL_LABEL}
        </button>
        <button
          className="btn"
          aria-pressed={file.pinned}
          onClick={() => pin.mutate({ id: file.id, pinned: !file.pinned }, { onError: fail })}
        >
          <PinIcon size={13} /> {file.pinned ? t("Unpin") : t("Pin")}
        </button>
      </div>

      <dl className="fi-fields">
        <div>
          <dt>{t("Workspace")}</dt>
          <dd>
            {ws ? (
              <>
                <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
                <span className="ellipsis">{ws.name}</span>
              </>
            ) : (
              <span className="muted">{t("None")}</span>
            )}
            <button className="link-button" onClick={() => setDialog("assign")}>
              {t("Change…")}</button>
          </dd>
        </div>
        <div>
          <dt>{t("Tags")}</dt>
          <dd>
            {file.tags.length ? (
              <span className="fi-tags">
                {file.tags.map((t) => (
                  <span key={t} className="tag-chip">
                    {t}
                  </span>
                ))}
              </span>
            ) : (
              <span className="muted">{t("None")}</span>
            )}
            <button className="link-button" onClick={() => setDialog("tags")}>
              {t("Edit…")}</button>
          </dd>
        </div>
        <div>
          <dt>{t("Category")}</dt>
          <dd>{CATEGORY_LABELS[file.category]}</dd>
        </div>
        <div>
          <dt>{t("Location")}</dt>
          <dd className="fi-path">
            <span className="mono" title={file.path}>
              {file.path}
            </span>
            <button className="link-button" onClick={() => void copyPath(file)}>
              {t("Copy path")}</button>
          </dd>
        </div>
      </dl>

      {dialog === "assign" && <AssignDialog file={file} onClose={() => setDialog(null)} />}
      {dialog === "tags" && <TagsDialog file={file} onClose={() => setDialog(null)} />}
    </aside>
  );
}
