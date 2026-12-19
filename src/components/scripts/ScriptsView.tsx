import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type RunSummary, type Script, type Workspace } from "../../lib/api";
import { queryKeys, useWorkspaces } from "../../lib/queries";
import {
  formatDuration,
  formatRunTime,
  isRunning,
  parseLog,
  platformsText,
  RUNTIME_LABELS,
  startRun,
  STATUS_TEXT,
  stopRun,
  useLiveRun,
  useRunLog,
  useScriptRuns,
  useSecretStatus,
  type Line,
} from "../../lib/scripts";
import { toast } from "../../lib/toast";
import { Modal } from "../Modal";
import { LockIcon, PencilIcon, PlayIcon, StopIcon, TrashIcon } from "../icons";
import { SecretDialog } from "./SecretDialog";

import { t } from "../../i18n";
type Props = {
  scripts: Script[];
  /** Show each script's workspace in the list (the library does). */
  showWorkspace?: boolean;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onEditCommand?: (s: Script) => void;
  onDeleteCommand?: (s: Script) => void;
};

/** A list of scripts on the left and the chosen one, ready to run, on the right. */
export function ScriptsView({
  scripts,
  showWorkspace,
  selectedId,
  onSelect,
  onEditCommand,
  onDeleteCommand,
}: Props) {
  const workspaces = useWorkspaces().data;
  const wsById = useMemo(() => new Map((workspaces ?? []).map((w) => [w.id, w])), [workspaces]);
  const selected = scripts.find((s) => s.id === selectedId) ?? scripts[0];

  return (
    <div className="scripts-view">
      <div className="script-list" role="listbox" aria-label={t("Scripts")}>
        {scripts.map((s) => (
          <ScriptRow
            key={s.id}
            script={s}
            ws={s.workspace_id !== null ? wsById.get(s.workspace_id) : undefined}
            showWorkspace={showWorkspace}
            selected={s.id === selected?.id}
            onSelect={() => onSelect(s.id)}
          />
        ))}
      </div>
      {selected && (
        <ScriptDetail
          key={selected.id}
          script={selected}
          ws={selected.workspace_id !== null ? wsById.get(selected.workspace_id) : undefined}
          onEditCommand={onEditCommand}
          onDeleteCommand={onDeleteCommand}
        />
      )}
    </div>
  );
}

function ScriptRow({
  script: s,
  ws,
  showWorkspace,
  selected,
  onSelect,
}: {
  script: Script;
  ws?: Workspace;
  showWorkspace?: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const live = useLiveRun(s.id);
  return (
    <button
      role="option"
      data-script-id={s.id}
      aria-selected={selected}
      className={selected ? "script-row selected" : "script-row"}
      onClick={onSelect}
    >
      <span className="script-row-top">
        {isRunning(live) && <span className="run-dot running" title={t("Running")} />}
        <span className="script-row-name">{s.name}</span>
        <span className="mono runtime-chip">{RUNTIME_LABELS[s.runtime]}</span>
      </span>
      <span className="script-row-sub">
        {showWorkspace && ws && (
          <>
            <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
            {ws.name} ·{" "}
          </>
        )}
        {s.available ? platformsText(s.platforms) : <span className="warn-text">{s.unavailable_reason}</span>}
        {s.last_run && s.last_run.status !== "running" && (
          <>
            {" · "}
            <span className={s.last_run.status === "ok" ? undefined : "warn-text"}>
              {STATUS_TEXT[s.last_run.status]}
              {s.last_run.duration_ms !== null && ` ${formatDuration(s.last_run.duration_ms)}`}
            </span>
          </>
        )}
      </span>
    </button>
  );
}

function ScriptDetail({
  script: s,
  ws,
  onEditCommand,
  onDeleteCommand,
}: {
  script: Script;
  ws?: Workspace;
  onEditCommand?: (s: Script) => void;
  onDeleteCommand?: (s: Script) => void;
}) {
  const qc = useQueryClient();
  const live = useLiveRun(s.id);
  const running = isRunning(live);
  const [values, setValues] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [secretFor, setSecretFor] = useState<string | null>(null);
  const secrets = useSecretStatus(s);
  const missingSecrets = (secrets.data ?? []).filter((x) => !x.set).map((x) => x.name);
  const variant = s.variants[0];
  const envValue = (name: string) => ws?.env.find((e) => e.key === name)?.value;

  const run = () => {
    setConfirming(false);
    const sent = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ""));
    void startRun(s, sent, () => {
      void qc.invalidateQueries({ queryKey: queryKeys.scripts });
    });
  };

  const where = s.command !== null ? t("Saved command") : (variant?.location ?? "");
  const notes = [
    s.params.length > 0 &&
      t("Values come from what you type, then the workspace Env, then the script default. Sent as environment variables."),
    s.secrets.length > 0 && t("Secrets stay in the system keychain and are hidden in the output."),
    s.confirm && t("Asks to confirm before running."),
  ].filter(Boolean);

  return (
    <section className="script-detail" aria-label={s.name}>
      <div className="script-head">
        <div className="script-head-text">
          <h2>{s.name}</h2>
          <p className="mono">
            {where} · {RUNTIME_LABELS[s.runtime]} · {platformsText(s.platforms)}
          </p>
        </div>
        {s.command !== null ? (
          <>
            {onEditCommand && (
              <button className="btn" onClick={() => onEditCommand(s)}>
                <PencilIcon size={14} />
                {t("Edit")}</button>
            )}
            {onDeleteCommand && (
              <button
                className="icon-button"
                aria-label={t("Delete command")}
                title={t("Delete command")}
                onClick={() => onDeleteCommand(s)}
                disabled={running}
              >
                <TrashIcon />
              </button>
            )}
          </>
        ) : (
          variant && (
            <button
              className="btn"
              onClick={() => api.fileOpen(variant.file_id).catch((e: Error) => toast(e.message, { error: true }))}
              disabled={variant.missing}
            >
              {t("Open file")}</button>
          )
        )}
        {running ? (
          <button className="btn run-btn stop" onClick={() => void stopRun(s.id)} disabled={live?.runId == null}>
            <StopIcon size={12} />
            {t("Stop")}</button>
        ) : (
          <button
            className="btn primary run-btn"
            onClick={() => (s.confirm ? setConfirming(true) : run())}
            disabled={!s.available || missingSecrets.length > 0}
            title={
              !s.available
                ? (s.unavailable_reason ?? undefined)
                : missingSecrets.length
                  ? t("Set {join} first", { join: missingSecrets.join(", ") })
                  : undefined
            }
          >
            <PlayIcon size={12} />
            {t("Run")}</button>
        )}
      </div>

      {!s.available && s.unavailable_reason && (
        <div className="banner" role="status">
          <span>{s.unavailable_reason}</span>
        </div>
      )}
      {s.workspace_hint && (
        <div className="banner" role="status">
          <span>
            {t("The header names workspace “{workspace_hint}”, which doesn't exist. Create it, or change the header, to use its Env.", { workspace_hint: s.workspace_hint })}</span>
        </div>
      )}
      {s.problems.length > 0 && (
        <details className="script-problems">
          <summary>
            {s.problems.length === 1 ? t("1 header line was skipped") : t("{n} header lines were skipped", { n: s.problems.length })}
          </summary>
          <ul>
            {s.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </details>
      )}

      {(s.params.length > 0 || s.secrets.length > 0) && (
        <div className="param-grid">
          {s.params.map((p) => {
            const env = envValue(p.name);
            return (
              <label key={p.name} className="param">
                {p.name}
                <input
                  className="input"
                  value={values[p.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [p.name]: e.target.value }))}
                  placeholder={env ?? p.default ?? t("Required")}
                  title={env !== undefined ? t("From the workspace Env") : p.default !== null ? t("Script default") : undefined}
                  spellCheck={false}
                  autoComplete="off"
                />
              </label>
            );
          })}
          {s.secrets.map((name) => {
            const set = secrets.data?.find((x) => x.name === name)?.set;
            return (
              <div key={name} className="param">
                {name}
                <button
                  className={set === false ? "secret-cell unset" : "secret-cell"}
                  onClick={() => setSecretFor(name)}
                  title={set ? t("Change or remove the saved value") : t("Save a value in the keychain")}
                >
                  <LockIcon size={14} />
                  {set === undefined ? "…" : set ? t("From Keychain") : t("Not set · Set…")}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {notes.length > 0 && <p className="script-note">{notes.join(" ")}</p>}

      <Console script={s} />

      {confirming && (
        <Modal title={t("Run {name}?", { name: s.name })} onClose={() => setConfirming(false)}>
          <p className="muted" style={{ margin: 0 }}>
            {t("This script asks to be confirmed before it runs.")}</p>
          <div className="dialog-actions">
            <button className="btn" onClick={() => setConfirming(false)}>
              {t("Cancel")}</button>
            <button className="btn primary" onClick={run} data-autofocus>
              {t("Run")}</button>
          </div>
        </Modal>
      )}
      {secretFor && (
        <SecretDialog
          script={s}
          name={secretFor}
          isSet={!!secrets.data?.find((x) => x.name === secretFor)?.set}
          workspaceName={ws?.name}
          onClose={() => setSecretFor(null)}
        />
      )}
    </section>
  );
}

/** The dark output panel: the live run, or a saved one picked below. */
function Console({ script: s }: { script: Script }) {
  const live = useLiveRun(s.id);
  const runs = useScriptRuns(s.id);
  const [picked, setPicked] = useState<number | null>(null);
  const history = runs.data ?? [];
  const saved: RunSummary | undefined =
    picked !== null ? history.find((r) => r.id === picked) : live ? undefined : history[0];
  const log = useRunLog(saved && saved.status !== "running" ? saved.id : null);

  const showLive = live && !saved;
  let lines: Line[] = [];
  let head: ReactNode = <span className="muted-dark">{t("No runs yet")}</span>;
  let dot = "idle";
  let when = "";
  let commandLine = "";
  let message: string | null = null;
  let dropped = 0;

  if (showLive) {
    lines = live.lines;
    dropped = live.dropped;
    dot = live.status === "running" ? "running" : live.status === "ok" ? "ok" : "bad";
    head = statusLine(live.status, live.exitCode, live.status === "running" ? null : live.durationMs);
    when = formatRunTime(new Date(live.startedAt).toISOString());
    commandLine = live.commandLine;
    message = live.message;
  } else if (saved) {
    lines = log.data ? parseLog(log.data) : [];
    dot = saved.status === "ok" ? "ok" : saved.status === "running" ? "running" : "bad";
    head = statusLine(saved.status, saved.exit_code, saved.duration_ms);
    when = formatRunTime(saved.started_at);
    message = saved.message;
  }

  // Follow the output while it streams, unless the user scrolled up.
  const pre = useRef<HTMLPreElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = pre.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  return (
    <div className="console">
      <div className="console-head">
        <span className={`run-dot ${dot}`} />
        {head}
        <span className="console-when">{when}</span>
      </div>
      <pre
        ref={pre}
        className="mono console-out"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
        aria-live="off"
      >
        {commandLine && <span className="console-cmd">$ {commandLine}{"\n"}</span>}
        {dropped > 0 && <span className="muted-dark">{t("… {dropped} earlier lines not shown", { dropped })}{"\n"}</span>}
        {lines.map((l, i) => (
          <span key={i} className={l.err ? "err" : undefined}>
            {l.text}
            {"\n"}
          </span>
        ))}
        {saved && log.isError && <span className="muted-dark">{log.error.message}</span>}
        {message && <span className="err">{message}</span>}
        {!showLive && !saved && !runs.isPending && (
          <span className="muted-dark">{t("Output shows here when the script runs.")}</span>
        )}
      </pre>
      {history.length > 0 && (
        <div className="console-runs">
          <span>{t("Recent runs")}</span>
          {live && (
            <button
              className={showLive ? "active" : undefined}
              onClick={() => setPicked(null)}
              aria-pressed={!!showLive}
            >
              {t("Latest")}</button>
          )}
          {history
            .filter((r) => r.id !== live?.runId)
            .slice(0, 5)
            .map((r) => (
            <button
              key={r.id}
              className={saved?.id === r.id ? "active" : undefined}
              aria-pressed={saved?.id === r.id}
              onClick={() => setPicked(r.id)}
            >
              {formatRunTime(r.started_at).replace(/^Today /, "")} ·{" "}
              <span className={r.status === "ok" ? undefined : "bad"}>
                {r.exit_code !== null ? t("exit {exit_code}", { exit_code: r.exit_code }) : STATUS_TEXT[r.status].toLowerCase()}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function statusLine(status: RunSummary["status"], exit: number | null, ms: number | null) {
  return (
    <span>
      {STATUS_TEXT[status]}
      {exit !== null && t(" · exit {exit}", { exit })}
      {ms !== null && ` · ${formatDuration(ms)}`}
    </span>
  );
}
