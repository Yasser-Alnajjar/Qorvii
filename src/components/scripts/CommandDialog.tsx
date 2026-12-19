import { useState, type FormEvent } from "react";
import type { Param, Platform, Script } from "../../lib/api";
import { useWorkspaces } from "../../lib/queries";
import { PLATFORM_LABELS, useCreateCommand, useUpdateCommand } from "../../lib/scripts";
import { Modal } from "../Modal";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { t } from "../../i18n";
/** “NAME = default” per line, or just NAME. */
function paramsToText(params: Param[]) {
  return params.map((p) => (p.default !== null ? `${p.name} = ${p.default}` : p.name)).join("\n");
}

function textToParams(text: string): Param[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf("=");
      return i < 0
        ? { name: l, default: null }
        : { name: l.slice(0, i).trim(), default: l.slice(i + 1).trim() };
    });
}

const PLATFORMS: Platform[] = ["mac", "windows"];

/** Saves a one-line command as a script: run by the login shell on Mac, PowerShell on Windows. */
export function CommandDialog({
  command,
  defaultWorkspace,
  onClose,
  onSaved,
}: {
  command?: Script;
  defaultWorkspace?: number | null;
  onClose: () => void;
  onSaved?: (s: Script) => void;
}) {
  const workspaces = (useWorkspaces().data ?? []).filter((w) => !w.archived || w.id === command?.workspace_id);
  const [name, setName] = useState(command?.name ?? "");
  const [text, setText] = useState(command?.command ?? "");
  const [workspace, setWorkspace] = useState<number | null>(command?.workspace_id ?? defaultWorkspace ?? null);
  const [params, setParams] = useState(paramsToText(command?.params ?? []));
  const [secrets, setSecrets] = useState((command?.secrets ?? []).join(", "));
  const [confirm, setConfirm] = useState(command?.confirm ?? false);
  const [platforms, setPlatforms] = useState<Platform[]>(command?.platforms ?? PLATFORMS);
  const create = useCreateCommand();
  const update = useUpdateCommand();
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !text.trim() || pending) return;
    const input = {
      name: name.trim(),
      command: text.trim(),
      workspace_id: workspace,
      params: textToParams(params),
      secrets: secrets
        .split(/[,\s]+/)
        .map((x) => x.trim())
        .filter(Boolean),
      confirm,
      platforms,
    };
    const done = {
      onSuccess: (s: Script) => {
        onSaved?.(s);
        onClose();
      },
    };
    if (command) update.mutate({ id: command.id, input }, done);
    else create.mutate(input, done);
  }

  return (
    <Modal title={command ? t("Edit command") : t("New command")} onClose={onClose} className="command-dialog">
      <form onSubmit={submit}>
        <label className="field" htmlFor="cmd-name">
          {t("Name")}</label>
        <input
          id="cmd-name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("e.g. Tail API logs")}
          maxLength={80}
          data-autofocus
          autoComplete="off"
        />

        <label className="field" htmlFor="cmd-text">
          {t("Command")}</label>
        <textarea
          id="cmd-text"
          className="input mono"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'ssh "$HOST" tail -f /var/log/api.log'}
          spellCheck={false}
        />
        <p className="field-hint">{t("Runs in your login shell on Mac and in PowerShell on Windows, in your home folder.")}</p>

        <div className="field-row">
          <div>
            <label className="field" htmlFor="cmd-ws">
              {t("Workspace")}</label>
            <Select value={workspace === null ? "none" : String(workspace)} onValueChange={(v) => setWorkspace(v === "none" ? null : Number(v))}>
              <SelectTrigger id="cmd-ws">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("None")}</SelectItem>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={String(w.id)}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <span className="field">{t("Runs on")}</span>
            <div className="check-row">
              {PLATFORMS.map((p) => (
                <label key={p} className="check">
                  <Checkbox
                    checked={platforms.includes(p)}
                    onCheckedChange={(on) =>
                      setPlatforms((cur) =>
                        on === true ? PLATFORMS.filter((x) => x === p || cur.includes(x)) : cur.filter((x) => x !== p),
                      )
                    }
                  />
                  {PLATFORM_LABELS[p]}
                </label>
              ))}
            </div>
          </div>
        </div>

        <label className="field" htmlFor="cmd-params">
          {t("Parameters")}</label>
        <textarea
          id="cmd-params"
          className="input mono"
          rows={2}
          value={params}
          onChange={(e) => setParams(e.target.value)}
          placeholder={t("HOST = staging.example.com\nBRANCH")}
          spellCheck={false}
        />
        <p className="field-hint">{t("One per line, with an optional default. Passed as environment variables.")}</p>

        <label className="field" htmlFor="cmd-secrets">
          {t("Secrets")}</label>
        <input
          id="cmd-secrets"
          className="input mono"
          value={secrets}
          onChange={(e) => setSecrets(e.target.value)}
          placeholder={t("DEPLOY_TOKEN")}
          spellCheck={false}
          autoComplete="off"
        />

        <label className="check" style={{ marginTop: 14 }}>
          <Checkbox checked={confirm} onCheckedChange={(c) => setConfirm(c === true)} />
          {t("Ask to confirm before running")}
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error.message}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}</button>
          <button type="submit" className="btn primary" disabled={!name.trim() || !text.trim() || pending}>
            {command ? t("Save") : t("Create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
