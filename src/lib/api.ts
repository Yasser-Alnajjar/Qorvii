// Typed wrappers for the Rust commands. Every command goes through `call`,
// which turns the Rust `AppError` into an `ApiError` the UI can show.

import { invoke } from "@tauri-apps/api/core";

export type ApiErrorKind = "db" | "io" | "not_found" | "invalid" | "conflict" | "internal";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;

  constructor(kind: ApiErrorKind, message: string) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
  }
}

function toApiError(e: unknown): ApiError {
  if (e && typeof e === "object" && "kind" in e && "message" in e) {
    const { kind, message } = e as { kind: ApiErrorKind; message: string };
    return new ApiError(kind, message);
  }
  if (e instanceof Error) return new ApiError("internal", e.message);
  return new ApiError("internal", String(e));
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    throw toApiError(e);
  }
}

export type AppInfo = {
  version: string;
  db_path: string;
  schema_version: number;
};

export type EnvVar = { key: string; value: string };

export type Workspace = {
  id: number;
  name: string;
  /** `#rrggbb` */
  color: string | null;
  archived: boolean;
  env: EnvVar[];
  file_count: number;
  script_count: number;
  created_at: string;
};

export type NewWorkspace = { name: string; color?: string | null; env?: EnvVar[] };
export type WorkspacePatch = { name?: string; color?: string; env?: EnvVar[] };

export type RootMode = "index_only" | "managed";

/** A folder the user added. */
export type Root = {
  id: number;
  path: string;
  /** The path with the home folder shown as `~`. */
  display_path: string;
  name: string;
  mode: RootMode;
  /** False while the folder can't be reached, such as an unplugged disk. */
  online: boolean;
  added_at: string;
  last_scan_at: string | null;
  file_count: number;
  missing_count: number;
  total_size: number;
};

export type IndexState = "queued" | "walking" | "indexing" | "idle" | "offline" | "error";

/** What the indexer is doing with one folder. Also sent as `index://progress`. */
export type IndexStatus = {
  root_id: number;
  state: IndexState;
  found: number;
  done: number;
  total: number;
  message: string | null;
};

export const api = {
  appInfo: () => call<AppInfo>("app_info"),

  workspaceList: () => call<Workspace[]>("workspace_list"),
  workspaceCreate: (input: NewWorkspace) => call<Workspace>("workspace_create", { input }),
  workspaceUpdate: (id: number, patch: WorkspacePatch) =>
    call<Workspace>("workspace_update", { id, patch }),
  workspaceArchive: (id: number) => call<Workspace>("workspace_archive", { id }),
  workspaceUnarchive: (id: number) => call<Workspace>("workspace_unarchive", { id }),

  rootList: () => call<Root[]>("root_list"),
  rootAdd: (path: string) => call<Root>("root_add", { path }),
  /** Forgets the folder's metadata. Nothing on disk changes. */
  rootRemove: (id: number) => call<void>("root_remove", { id }),
  rootSetMode: (id: number, mode: RootMode) => call<Root>("root_set_mode", { id, mode }),
  rootRescan: (id: number) => call<void>("root_rescan", { id }),
  indexStatus: () => call<IndexStatus[]>("index_status"),

  ignoreGet: () => call<string[]>("ignore_get"),
  ignoreSet: (patterns: string[]) => call<string[]>("ignore_set", { patterns }),
  ignoreDefaults: () => call<string[]>("ignore_defaults"),
};
