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

export const api = {
  appInfo: () => call<AppInfo>("app_info"),

  workspaceList: () => call<Workspace[]>("workspace_list"),
  workspaceCreate: (input: NewWorkspace) => call<Workspace>("workspace_create", { input }),
  workspaceUpdate: (id: number, patch: WorkspacePatch) =>
    call<Workspace>("workspace_update", { id, patch }),
  workspaceArchive: (id: number) => call<Workspace>("workspace_archive", { id }),
  workspaceUnarchive: (id: number) => call<Workspace>("workspace_unarchive", { id }),
};
