// Typed wrappers for the Rust commands. Every command goes through `call`,
// which turns the Rust `AppError` into an `ApiError` the UI can show.

import { invoke } from "@tauri-apps/api/core";

export type ApiErrorKind = "db" | "io" | "not_found" | "invalid" | "internal";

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

export const api = {
  appInfo: () => call<AppInfo>("app_info"),
};
