import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import type { Workspace } from "../lib/api";
import { useCreateWorkspace, useWorkspaces } from "../lib/queries";
import { useLinkFolder } from "../lib/files";
import { setCurrentWorkspace } from "../lib/currentWorkspace";
import { markQueued } from "../lib/indexer";
import { pickFolder } from "../lib/pickFolder";
import { nextColor } from "../lib/workspace";
import { isMac } from "../lib/search";
import { Logo } from "./Logo";
import { FolderPlusIcon } from "./icons";

import { t, tx } from "../i18n";

/**
 * First launch, in two steps: a workspace (one per company, client or
 * project), then its first folder. Everything in Qorvii lives in a workspace,
 * so the first step can't be skipped; the second can.
 */
export function Welcome({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const create = useCreateWorkspace();
  const link = useLinkFolder();
  const existing = useWorkspaces().data ?? [];
  const [ws, setWs] = useState<Workspace | null>(null);
  const [name, setName] = useState("");
  const nameId = useId();

  function finish(target: Workspace) {
    setCurrentWorkspace(target.id);
    onDone();
    navigate(`/workspaces/${target.id}`);
  }

  function makeWorkspace(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || create.isPending) return;
    create.mutate(
      { name: trimmed, color: nextColor(existing.map((w) => w.color)) },
      {
        onSuccess: (made) => {
          setCurrentWorkspace(made.id);
          setWs(made);
        },
      },
    );
  }

  async function addFolder() {
    if (!ws) return;
    const path = await pickFolder();
    if (!path) return;
    link.mutate(
      { workspaceId: ws.id, path },
      {
        onSuccess: (l) => {
          markQueued(l.root_id);
          finish(ws);
        },
      },
    );
  }

  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo />
        <h1>{t("Welcome to Qorvii")}</h1>
        {!ws ? (
          <form onSubmit={makeWorkspace}>
            <p>
              {t("Everything in Qorvii lives in a workspace: one per company, client or project. It holds that company's folders, files, scripts, tasks and notes, and nothing from the others.")}
            </p>
            <label className="field" htmlFor={nameId}>
              {t("Name your first workspace")}
            </label>
            <input
              id={nameId}
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                create.reset();
              }}
              placeholder={t("e.g. Example Co")}
              maxLength={60}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
            {create.error && (
              <p className="form-error" role="alert">
                {create.error.message}
              </p>
            )}
            <div className="welcome-actions">
              <button className="btn primary" disabled={!name.trim() || create.isPending}>
                {t("Create workspace")}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p>
              {tx("Now add a folder {name} works in. Qorvii leaves your files where they are and indexes their names, sizes and dates. It reads a small part of each file only to recognize it after a move or rename. Nothing on disk changes unless you switch the folder to Managed and approve a plan.", {
                name: <b>{ws.name}</b>,
              })}
            </p>
            <ol className="welcome-steps">
              <li>{t("Its files can be searched in seconds.")}</li>
              <li>{t("Add tasks, notes and scripts to the workspace as you go.")}</li>
              <li>
                {tx("Press {key} to find any file, folder, script or task in it.", { key: <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd> })}
              </li>
            </ol>
            {link.error && (
              <p className="form-error" role="alert">
                {link.error.message}
              </p>
            )}
            <div className="welcome-actions">
              <button className="btn primary" onClick={addFolder} disabled={link.isPending}>
                <FolderPlusIcon />
                {t("Add a folder")}
              </button>
              <button className="btn" onClick={() => finish(ws)}>
                {t("Skip for now")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
