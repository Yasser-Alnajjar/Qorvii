import { invoke } from "@tauri-apps/api/core";

export type AppInfo = {
  version: string;
  db_path: string;
  schema_version: number;
};

export const api = {
  appInfo: () => invoke<AppInfo>("app_info"),
};
