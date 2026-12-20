import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type RunSummary,
  type Script,
  type Workspace,
} from "../../lib/api";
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
  useIgnoreScript,
  useLiveRun,
  useRunLog,
  useScriptRuns,
  useSecretStatus,
  type Line,
} from "../../lib/scripts";
import { toast } from "../../lib/toast";
import { plural } from "../../lib/format";
import { highlight } from "../../lib/highlight";
import { Modal } from "../Modal";
import {
  BackIcon,
  ForwardIcon,
  LockIcon,
  PencilIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
} from "../icons";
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
  const wsById = useMemo(
    () => new Map((workspaces ?? []).map((w) => [w.id, w])),
    [workspaces],
  );
  const selected = scripts.find((s) => s.id === selectedId) ?? scripts[0];

  // Scripts ticked for a batch action. Ids that left the list drop out.
  const [ticked, setTicked] = useState<number[]>([]);
  const anchor = useRef<number | null>(null);
  const { ignore } = useIgnoreScript();
  const chosen = scripts.filter((s) => ticked.includes(s.id));
  const files = chosen.filter((s) => s.command === null);

  const tick = (id: number, e?: MouseEvent) => {
    const at = scripts.findIndex((s) => s.id === id);
    const from =
      anchor.current === null
        ? -1
        : scripts.findIndex((s) => s.id === anchor.current);
    if (e?.shiftKey && from >= 0) {
      const [a, b] = from < at ? [from, at] : [at, from];
      const range = scripts.slice(a, b + 1).map((s) => s.id);
      setTicked((cur) => [...new Set([...cur, ...range])]);
    } else {
      setTicked((cur) =>
        cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
      );
    }
    anchor.current = id;
  };

  const ignoreChosen = async () => {
    try {
      for (const s of files) await ignore.mutateAsync(s.id);
      toast(t("{n} ignored", { n: plural(files.length, "script") }));
      setTicked([]);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { error: true });
    }
  };

  return (
    <div className="scripts-view">
      <div
        className="script-list"
        role="listbox"
        aria-multiselectable="true"
        aria-label={t("Scripts")}
      >
        {chosen.length > 0 && (
          <div
            className="script-batch"
            role="toolbar"
            aria-label={t("Selected scripts")}
          >
            <span>{t("{n} selected", { n: chosen.length })}</span>
            <button
              className="btn"
              onClick={() => void ignoreChosen()}
              disabled={files.length === 0 || ignore.isPending}
              title={
                files.length === 0
                  ? t("Saved commands can't be ignored. Delete them instead.")
                  : undefined
              }
            >
              {t("Ignore")}
            </button>
            <button className="btn" onClick={() => setTicked([])}>
              {t("Clear")}
            </button>
          </div>
        )}
        {scripts.map((s) => (
          <ScriptRow
            key={s.id}
            script={s}
            ws={
              s.workspace_id !== null ? wsById.get(s.workspace_id) : undefined
            }
            showWorkspace={showWorkspace}
            selected={s.id === selected?.id}
            ticked={ticked.includes(s.id)}
            anyTicked={ticked.length > 0}
            onTick={(e) => tick(s.id, e)}
            onSelect={(e) =>
              e.metaKey || e.ctrlKey || e.shiftKey
                ? tick(s.id, e)
                : onSelect(s.id)
            }
          />
        ))}
      </div>
      {selected && (
        <ScriptDetail
          key={selected.id}
          script={selected}
          ws={
            selected.workspace_id !== null
              ? wsById.get(selected.workspace_id)
              : undefined
          }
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
  ticked,
  anyTicked,
  onTick,
  onSelect,
}: {
  script: Script;
  ws?: Workspace;
  showWorkspace?: boolean;
  selected: boolean;
  ticked: boolean;
  anyTicked: boolean;
  onTick: (e: MouseEvent) => void;
  onSelect: (e: MouseEvent) => void;
}) {
  const live = useLiveRun(s.id);
  return (
    <div
      className={
        ticked
          ? "script-row-wrap ticked"
          : anyTicked
            ? "script-row-wrap any"
            : "script-row-wrap"
      }
    >
      <input
        type="checkbox"
        className="script-tick"
        checked={ticked}
        onChange={() => undefined}
        onClick={onTick}
        aria-label={t("Select {name}", { name: s.name })}
      />
      <button
        role="option"
        data-script-id={s.id}
        aria-selected={selected}
        className={selected ? "script-row selected" : "script-row"}
        onClick={onSelect}
      >
        <span className="script-row-top">
          {isRunning(live) && (
            <span className="run-dot running" title={t("Running")} />
          )}
          <span className="script-row-name">{s.name}</span>
          <span className="mono runtime-chip">{RUNTIME_LABELS[s.runtime]}</span>
        </span>
        <span className="script-row-sub">
          {showWorkspace && ws && (
            <>
              <span
                className="ws-dot"
                style={{ background: ws.color ?? "var(--muted)" }}
              />
              {ws.name} ·{" "}
            </>
          )}
          {s.available ? (
            platformsText(s.platforms)
          ) : (
            <span className="warn-text">{s.unavailable_reason}</span>
          )}
          {s.last_run && s.last_run.status !== "running" && (
            <>
              {" · "}
              <span
                className={s.last_run.status === "ok" ? undefined : "warn-text"}
              >
                {STATUS_TEXT[s.last_run.status]}
                {s.last_run.duration_ms !== null &&
                  ` ${formatDuration(s.last_run.duration_ms)}`}
              </span>
            </>
          )}
        </span>
      </button>
    </div>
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
  const missingSecrets = (secrets.data ?? [])
    .filter((x) => !x.set)
    .map((x) => x.name);
  const variant = s.variants[0];
  const envValue = (name: string) => ws?.env.find((e) => e.key === name)?.value;

  const run = () => {
    setConfirming(false);
    const sent = Object.fromEntries(
      Object.entries(values).filter(([, v]) => v !== ""),
    );
    void startRun(s, sent, () => {
      void qc.invalidateQueries({ queryKey: queryKeys.scripts });
    });
  };

  const where =
    s.command !== null ? t("Saved command") : (variant?.location ?? "");
  const notes = [
    s.params.length > 0 &&
      t(
        "Values come from what you type, then the workspace Env, then the script default. Sent as environment variables.",
      ),
    s.secrets.length > 0 &&
      t("Secrets stay in the system keychain and are hidden in the output."),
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
                {t("Edit")}
              </button>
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
              onClick={() =>
                api
                  .fileOpen(variant.file_id)
                  .catch((e: Error) => toast(e.message, { error: true }))
              }
              disabled={variant.missing}
            >
              {t("Open file")}
            </button>
          )
        )}
        {running ? (
          <button
            className="btn run-btn stop"
            onClick={() => void stopRun(s.id)}
            disabled={live?.runId == null}
          >
            <StopIcon size={12} />
            {t("Stop")}
          </button>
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
            {t("Run")}
          </button>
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
            {t(
              "The header names workspace “{workspace_hint}”, which doesn't exist. Create it, or change the header, to use its Env.",
              { workspace_hint: s.workspace_hint },
            )}
          </span>
        </div>
      )}
      {s.problems.length > 0 && (
        <details className="script-problems">
          <summary>
            {s.problems.length === 1
              ? t("1 header line was skipped")
              : t("{n} header lines were skipped", { n: s.problems.length })}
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
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [p.name]: e.target.value }))
                  }
                  placeholder={env ?? p.default ?? t("Required")}
                  title={
                    env !== undefined
                      ? t("From the workspace Env")
                      : p.default !== null
                        ? t("Script default")
                        : undefined
                  }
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
                  className={
                    set === false ? "secret-cell unset" : "secret-cell"
                  }
                  onClick={() => setSecretFor(name)}
                  title={
                    set
                      ? t("Change or remove the saved value")
                      : t("Save a value in the keychain")
                  }
                >
                  <LockIcon size={14} />
                  {set === undefined
                    ? "…"
                    : set
                      ? t("From Keychain")
                      : t("Not set · Set…")}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {notes.length > 0 && <p className="script-note">{notes.join(" ")}</p>}

      <Source script={s} />

      <Console script={s} />

      {confirming && (
        <Modal
          title={t("Run {name}?", { name: s.name })}
          onClose={() => setConfirming(false)}
        >
          <p className="muted" style={{ margin: 0 }}>
            {t("This script asks to be confirmed before it runs.")}
          </p>
          <div className="dialog-actions">
            <button className="btn" onClick={() => setConfirming(false)}>
              {t("Cancel")}
            </button>
            <button className="btn primary" onClick={run} data-autofocus>
              {t("Run")}
            </button>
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

/** The versions a script's file has had through saves made here, so a save can
 *  be taken back and done again. Kept while the app is open. */
const saved = new Map<number, { versions: string[]; at: number }>();

/** What the script does: a saved command, or the text of the file that runs.
 *  Read-only until the person chooses to edit the file. */
function Source({ script: s }: { script: Script }) {
  const qc = useQueryClient();
  const variant = s.variants[0];
  const key = [...queryKeys.scripts, "source", variant?.file_id];
  const file = useQuery({
    queryKey: key,
    queryFn: () => api.scriptSource(variant.file_id),
    enabled: s.command === null && !!variant && !variant.missing,
  });
  // What is being typed, with the steps taken, so each can be undone and redone.
  const [hist, setHist] = useState<{
    steps: string[];
    at: number;
    typedAt: number;
  } | null>(null);
  const draft = hist ? hist.steps[hist.at] : null;
  const setDraft = (text: string | null) =>
    setHist(text === null ? null : { steps: [text], at: 0, typedAt: 0 });
  /** A new step; typing in quick bursts counts as one, as in an editor. */
  const type = (text: string) =>
    setHist((h) => {
      if (!h || h.steps[h.at] === text) return h;
      const now = Date.now();
      const keep = h.steps.slice(0, h.at + 1);
      if (now - h.typedAt < 600 && h.at > 0) keep[h.at] = text;
      else keep.push(text);
      return { steps: keep, at: keep.length - 1, typedAt: now };
    });
  const undo = () =>
    setHist((h) => (h && h.at > 0 ? { ...h, at: h.at - 1, typedAt: 0 } : h));
  const redo = () =>
    setHist((h) =>
      h && h.at < h.steps.length - 1 ? { ...h, at: h.at + 1, typedAt: 0 } : h,
    );
  const canUndo = !!hist && hist.at > 0;
  const canRedo = !!hist && hist.at < hist.steps.length - 1;
  const colors = useRef<HTMLPreElement>(null);
  const editing = draft !== null;
  const fileId = variant?.file_id;
  const [, bump] = useState(0);
  /** Writes the text, then reads the script again: its header may have changed. */
  const write = async (text: string) => {
    await api.scriptSaveSource(fileId, text);
    await api.scriptRefresh();
    await qc.invalidateQueries({ queryKey: queryKeys.scripts });
  };
  const save = useMutation({
    mutationFn: async (text: string) => {
      const before = file.data?.text ?? "";
      await write(text);
      // A save made after the file changed elsewhere starts the versions again.
      let h = saved.get(fileId);
      if (!h || h.versions[h.at] !== before) h = { versions: [before], at: 0 };
      h.versions = [...h.versions.slice(0, h.at + 1), text];
      h.at = h.versions.length - 1;
      saved.set(fileId, h);
    },
    onSuccess: () => {
      setDraft(null);
      toast(t("Saved"));
    },
    onError: (e: Error) => toast(e.message, { error: true }),
  });
  /** Goes back to the version before the last save, or forward again. */
  const step = useMutation({
    mutationFn: async (by: -1 | 1) => {
      const h = saved.get(fileId)!;
      await write(h.versions[h.at + by]);
      h.at += by;
    },
    onSuccess: () => bump((n) => n + 1),
    onError: (e: Error) => toast(e.message, { error: true }),
  });

  const text = s.command ?? file.data?.text;
  const h = saved.get(fileId);
  // Only while the file is still what was saved here.
  const live = !!h && h.versions[h.at] === text;
  const canUndoSave = live && h.at > 0;
  const canRedoSave = live && h.at < h.versions.length - 1;
  const html = useMemo(
    () => (text === undefined ? "" : highlight(text, s.runtime)),
    [text, s.runtime],
  );
  // What is being typed, coloured as it changes. The extra line keeps the
  // coloured copy as tall as the box when the text ends with a newline.
  const draftHtml = useMemo(
    () => (draft === null ? "" : highlight(draft, s.runtime) + "\n"),
    [draft, s.runtime],
  );
  if (text === undefined && !file.isError) return null;

  const canEdit =
    s.command === null &&
    !!file.data &&
    !file.data.truncated &&
    !variant?.missing;
  const dirty = editing && draft !== text;

  return (
    <details className="script-source" open>
      <summary>
        {s.command !== null ? t("Command") : t("Source")}
        {canEdit && (
          <span
            className="script-source-actions"
            onClick={(e) => e.preventDefault()}
          >
            {editing ? (
              <>
                <span className="muted">
                  {dirty ? t("Unsaved changes") : t("Editing")}
                </span>
                <button
                  className="icon-button"
                  onClick={undo}
                  disabled={!canUndo || save.isPending}
                  aria-label={t("Undo")}
                  title={t("Undo")}
                >
                  <BackIcon size={14} className="rtl-flip" />
                </button>
                <button
                  className="icon-button"
                  onClick={redo}
                  disabled={!canRedo || save.isPending}
                  aria-label={t("Redo")}
                  title={t("Redo")}
                >
                  <ForwardIcon size={14} className="rtl-flip" />
                </button>
                <button
                  className="btn"
                  onClick={() => setDraft(null)}
                  disabled={save.isPending}
                >
                  {t("Cancel")}
                </button>
                <button
                  className="btn primary"
                  onClick={() => save.mutate(draft)}
                  disabled={!dirty || save.isPending}
                >
                  {t("Save")}
                </button>
              </>
            ) : (
              <>
                <span className="muted">{t("Read-only")}</span>
                {(canUndoSave || canRedoSave) && (
                  <>
                    <button
                      className="btn"
                      onClick={() => step.mutate(-1)}
                      disabled={!canUndoSave || step.isPending}
                      title={t(
                        "Put back the version from before the last save",
                      )}
                    >
                      <BackIcon size={14} className="rtl-flip" />
                      {t("Undo save")}
                    </button>
                    <button
                      className="btn"
                      onClick={() => step.mutate(1)}
                      disabled={!canRedoSave || step.isPending}
                      title={t("Put back the version you undid")}
                    >
                      <ForwardIcon size={14} className="rtl-flip" />
                      {t("Redo save")}
                    </button>
                  </>
                )}
                <button
                  className="btn"
                  onClick={() => setDraft(file.data!.text)}
                >
                  <PencilIcon size={14} />
                  {t("Edit")}
                </button>
              </>
            )}
          </span>
        )}
      </summary>
      {file.isError ? (
        <p className="form-error">{file.error.message}</p>
      ) : editing ? (
        <div className="script-editor-wrap">
          <pre
            className="mono script-editor-colors"
            aria-hidden="true"
            ref={colors}
          >
            <code dangerouslySetInnerHTML={{ __html: draftHtml }} />
          </pre>
          <textarea
            className="script-editor mono"
            value={draft}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                e.preventDefault();
                if (dirty && !save.isPending) save.mutate(draft);
              } else if (
                (e.metaKey || e.ctrlKey) &&
                !e.altKey &&
                e.key.toLowerCase() === "z"
              ) {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
              } else if (
                e.ctrlKey &&
                !e.metaKey &&
                e.key.toLowerCase() === "y"
              ) {
                e.preventDefault();
                redo();
              }
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={t("Edit {name}", { name: s.name })}
            onScroll={(e) => {
              if (colors.current) {
                colors.current.scrollTop = e.currentTarget.scrollTop;
                colors.current.scrollLeft = e.currentTarget.scrollLeft;
              }
            }}
            autoFocus
          />
        </div>
      ) : (
        <pre className="mono">
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </pre>
      )}
      {file.data?.truncated && (
        <p className="muted small">
          {t(
            "The file is too long to edit here. Only its start is shown. Use Open file to edit all of it.",
          )}
        </p>
      )}
    </details>
  );
}

/** The dark output panel: the live run, or a saved one picked below. */
function Console({ script: s }: { script: Script }) {
  const live = useLiveRun(s.id);
  const runs = useScriptRuns(s.id);
  const [picked, setPicked] = useState<number | null>(null);
  const history = runs.data ?? [];
  const saved: RunSummary | undefined =
    picked !== null
      ? history.find((r) => r.id === picked)
      : live
        ? undefined
        : history[0];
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
    dot =
      live.status === "running"
        ? "running"
        : live.status === "ok"
          ? "ok"
          : "bad";
    head = statusLine(
      live.status,
      live.exitCode,
      live.status === "running" ? null : live.durationMs,
    );
    when = formatRunTime(new Date(live.startedAt).toISOString());
    commandLine = live.commandLine;
    message = live.message;
  } else if (saved) {
    lines = log.data ? parseLog(log.data) : [];
    dot =
      saved.status === "ok"
        ? "ok"
        : saved.status === "running"
          ? "running"
          : "bad";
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
        {commandLine && (
          <span className="console-cmd">
            $ {commandLine}
            {"\n"}
          </span>
        )}
        {dropped > 0 && (
          <span className="muted-dark">
            {t("… {dropped} earlier lines not shown", { dropped })}
            {"\n"}
          </span>
        )}
        {lines.map((l, i) => (
          <span key={i} className={l.err ? "err" : undefined}>
            {l.text}
            {"\n"}
          </span>
        ))}
        {saved && log.isError && (
          <span className="muted-dark">{log.error.message}</span>
        )}
        {message && <span className="err">{message}</span>}
        {!showLive && !saved && !runs.isPending && (
          <span className="muted-dark">
            {t("Output shows here when the script runs.")}
          </span>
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
              {t("Latest")}
            </button>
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
                  {r.exit_code !== null
                    ? t("exit {exit_code}", { exit_code: r.exit_code })
                    : STATUS_TEXT[r.status].toLowerCase()}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function statusLine(
  status: RunSummary["status"],
  exit: number | null,
  ms: number | null,
) {
  return (
    <span>
      {STATUS_TEXT[status]}
      {exit !== null && t(" · exit {exit}", { exit })}
      {ms !== null && ` · ${formatDuration(ms)}`}
    </span>
  );
}
