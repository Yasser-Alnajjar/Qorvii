// Scripts: queries, and a small store that keeps each script's latest run
// (its output as it streams) so leaving the page doesn't lose it.

import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type CommandInput,
  type Platform,
  type RunEvent,
  type RunStatus,
  type Runtime,
  type Script,
} from "./api";
import { queryKeys } from "./queries";
import { notify } from "./notifications";

import { t, locale } from "../i18n";
export const RUNTIME_LABELS: Record<Runtime, string> = {
  python: t("Python"),
  node: t("Node"),
  shell: t("Shell"),
  powershell: "PowerShell",
  command: t("Command"),
};

export const PLATFORM_LABELS: Record<Platform, string> = { mac: t("Mac"), windows: t("Windows") };

export function platformsText(p: Platform[]) {
  return p.length ? p.map((x) => PLATFORM_LABELS[x]).join(", ") : t("No platform");
}

export const STATUS_TEXT: Record<RunStatus, string> = {
  running: t("Running"),
  ok: t("Finished"),
  failed: t("Failed"),
  stopped: t("Stopped"),
  timeout: t("Timed out"),
  error: t("Couldn't run"),
  interrupted: t("Interrupted"),
};

// Queries

export function useScripts(workspaceId: number | null = null) {
  return useQuery({
    queryKey: [...queryKeys.scripts, "list", workspaceId],
    queryFn: () => api.scriptList(workspaceId),
  });
}

export function useScriptFolders() {
  return useQuery({ queryKey: [...queryKeys.scripts, "folders"], queryFn: api.scriptFolderList });
}

export function useScriptRuns(id: number) {
  return useQuery({ queryKey: [...queryKeys.scripts, "runs", id], queryFn: () => api.scriptRuns(id) });
}

export function useRunLog(runId: number | null) {
  return useQuery({
    queryKey: [...queryKeys.scripts, "log", runId],
    queryFn: () => api.scriptRunLog(runId!),
    enabled: runId !== null,
    staleTime: Infinity,
  });
}

export function useSecretStatus(script: Script) {
  return useQuery({
    queryKey: [...queryKeys.scripts, "secrets", script.id],
    queryFn: () => api.secretStatus(script.id),
    enabled: script.secrets.length > 0,
  });
}

function useInvalidating<A, R>(fn: (a: A) => Promise<R>, alsoWorkspaces = true) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.scripts });
      if (alsoWorkspaces) void qc.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
}

export const useAddScriptFolder = () =>
  useInvalidating(({ path, workspaceId }: { path: string; workspaceId: number }) =>
    api.scriptFolderAdd(path, workspaceId),
  );
export const useRemoveScriptFolder = () => useInvalidating((id: number) => api.scriptFolderRemove(id));
export const useRefreshScripts = () => useInvalidating(() => api.scriptRefresh());
export const useCreateCommand = () => useInvalidating((input: CommandInput) => api.commandCreate(input));
export const useUpdateCommand = () =>
  useInvalidating(({ id, input }: { id: number; input: CommandInput }) => api.commandUpdate(id, input));
export const useDeleteCommand = () => useInvalidating((id: number) => api.commandDelete(id));
export const useSetSecret = () =>
  useInvalidating(
    ({ scriptId, name, value }: { scriptId: number; name: string; value: string }) =>
      api.secretSet(scriptId, name, value),
    false,
  );
export const useDeleteSecret = () =>
  useInvalidating(
    ({ scriptId, name }: { scriptId: number; name: string }) => api.secretDelete(scriptId, name),
    false,
  );

// Live runs

export type Line = { text: string; err: boolean };

export type LiveRun = {
  runId: number | null;
  scriptId: number;
  status: RunStatus;
  commandLine: string;
  lines: Line[];
  /** Lines dropped from the top to keep memory bounded. */
  dropped: number;
  startedAt: number;
  exitCode: number | null;
  durationMs: number | null;
  message: string | null;
};

const MAX_LINES = 5000;
let runs = new Map<number, LiveRun>();
const listeners = new Set<() => void>();
let flushQueued = false;

function emit() {
  listeners.forEach((l) => l());
}

/** Output can arrive fast; repaint at most once a frame. */
function emitSoon() {
  if (flushQueued) return;
  flushQueued = true;
  requestAnimationFrame(() => {
    flushQueued = false;
    emit();
  });
}

function update(scriptId: number, fn: (r: LiveRun) => LiveRun) {
  const r = runs.get(scriptId);
  if (!r) return;
  runs = new Map(runs).set(scriptId, fn(r));
}

export function useLiveRun(scriptId: number): LiveRun | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => runs.get(scriptId),
  );
}

export function isRunning(r: LiveRun | undefined) {
  return r?.status === "running";
}

/** Puts a finished run in the notification center. A run you stopped needs no news. */
function announceRun(script: Script, status: RunStatus, message: string | null) {
  if (status === "running" || status === "stopped") return;
  const ok = status === "ok";
  notify({
    kind: ok ? "script" : "error",
    title: ok ? t("“{name}” finished", { name: script.name }) : t("“{name}” failed", { name: script.name }),
    body: ok ? undefined : (message ?? undefined),
    link: script.workspace_id != null ? `/workspaces/${script.workspace_id}/scripts` : "/scripts",
  });
}

/** Starts a script and streams its output into the store. */
export async function startRun(
  script: Script,
  values: Record<string, string>,
  onDone: () => void,
): Promise<void> {
  runs = new Map(runs).set(script.id, {
    runId: null,
    scriptId: script.id,
    status: "running",
    commandLine: "",
    lines: [],
    dropped: 0,
    startedAt: Date.now(),
    exitCode: null,
    durationMs: null,
    message: null,
  });
  emit();

  const onEvent = (e: RunEvent) => {
    switch (e.kind) {
      case "started":
        update(script.id, (r) => ({ ...r, runId: e.run_id, commandLine: e.command_line }));
        emit();
        break;
      case "stdout":
      case "stderr":
        update(script.id, (r) => {
          const lines = [...r.lines, { text: e.text, err: e.kind === "stderr" }];
          const over = lines.length - MAX_LINES;
          return over > 0
            ? { ...r, lines: lines.slice(over), dropped: r.dropped + over }
            : { ...r, lines };
        });
        emitSoon();
        break;
      case "exit":
        update(script.id, (r) => ({
          ...r,
          runId: e.run_id,
          status: e.status,
          exitCode: e.exit_code,
          durationMs: e.duration_ms,
          message: e.message,
        }));
        emit();
        announceRun(script, e.status, e.message);
        onDone();
        break;
    }
  };

  try {
    const runId = await api.scriptRun(script.id, values, onEvent);
    update(script.id, (r) => ({ ...r, runId: r.runId ?? runId }));
    emit();
  } catch (e) {
    update(script.id, (r) => ({
      ...r,
      status: "error",
      message: e instanceof Error ? e.message : String(e),
    }));
    emit();
  }
}

export async function stopRun(scriptId: number) {
  const r = runs.get(scriptId);
  if (r?.runId != null) await api.scriptStop(r.runId);
}

/** Forgets the live run, so the console shows a saved one instead. */
export function clearLiveRun(scriptId: number) {
  if (isRunning(runs.get(scriptId))) return;
  const next = new Map(runs);
  next.delete(scriptId);
  runs = next;
  emit();
}

/** Splits a saved log into lines, marking those that came on stderr. */
export function parseLog(text: string): Line[] {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((l) =>
    l.startsWith("[stderr] ") ? { text: l.slice(9), err: true } : { text: l, err: false },
  );
}

export function formatDuration(ms: number | null) {
  if (ms === null) return "";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return t("{v} s", { v: s.toFixed(1) });
  const m = Math.floor(s / 60);
  return t("{m} min {v} s", { m, v: Math.round(s % 60) });
}

/** "Today 11:42", "Yesterday 09:10" or "Dec 6". */
export function formatRunTime(iso: string) {
  const d = new Date(iso.includes("T") || iso.endsWith("Z") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return t("Today {time}", { time });
  if (diff === 1) return t("Yesterday {time}", { time });
  return d.toLocaleDateString(locale(), {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function useIgnoredScripts(workspaceId: number) {
  return useQuery({
    queryKey: [...queryKeys.scripts, "ignored", workspaceId],
    queryFn: () => api.scriptIgnored(workspaceId),
  });
}

/** Ignoring a script, or bringing it back, changes the list and the counts. */
export function useIgnoreScript() {
  const qc = useQueryClient();
  const done = () =>
    Promise.all([queryKeys.scripts, queryKeys.workspaces].map((queryKey) => qc.invalidateQueries({ queryKey })));
  return {
    ignore: useMutation({ mutationFn: (id: number) => api.scriptIgnore(id), onSuccess: done }),
    restore: useMutation({
      mutationFn: (x: { root_id: number; rel_path: string }) => api.scriptUnignore(x.root_id, x.rel_path),
      onSuccess: done,
    }),
  };
}
