// Typed wrappers for the Rust commands. Every command goes through `call`,
// which turns the Rust `AppError` into an `ApiError` the UI can show.

import { Channel, invoke } from "@tauri-apps/api/core";

export type ApiErrorKind =
  "db" | "io" | "not_found" | "invalid" | "conflict" | "internal";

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

async function call<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    throw toApiError(e);
  }
}

/** Sync between your own devices through a folder you pick. */
export type SyncStatus = {
  /** The folder picked; null when sync is off. */
  folder: string | null;
  device_name: string;
  /** UTC, ISO 8601. */
  last_at: string | null;
  error: string | null;
  /** Other devices seen in the folder last time. */
  devices: number;
};

export type SyncReport = {
  devices: number;
  applied: number;
  skipped: string[];
};

export type AppInfo = {
  version: string;
  db_path: string;
  schema_version: number;
  /** This program; `<exe_path> --mcp` starts the MCP server. */
  exe_path: string;
};

/** An AI tool's MCP server that is running right now. */
export type McpClient = {
  pid: number;
  /** Seconds since the Unix epoch. */
  started_at: number;
  read_only: boolean;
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
  /** Folders linked to the workspace. */
  folder_count: number;
  created_at: string;
  /** The saved template its files follow. */
  template_id: number | null;
  /** Its own ignore lines, applied inside every folder linked to it. */
  ignore: string[];
};

export type NewWorkspace = {
  name: string;
  color?: string | null;
  env?: EnvVar[];
};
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
  /** The workspace the whole folder is linked to, if any. */
  workspace_id: number | null;
};

export type IndexState =
  "queued" | "walking" | "indexing" | "idle" | "offline" | "error";

/** What the indexer is doing with one folder. Also sent as `index://progress`. */
export type IndexStatus = {
  root_id: number;
  state: IndexState;
  found: number;
  done: number;
  total: number;
  message: string | null;
};

export type Category =
  | "contracts"
  | "finance"
  | "documents"
  | "images"
  | "code"
  | "archives"
  | "media"
  | "other";

/** One indexed file, as the files table shows it. */
export type FileRow = {
  id: number;
  root_id: number;
  /** `/`-separated, relative to the root. */
  rel_path: string;
  name: string;
  ext: string | null;
  category: Category;
  size: number;
  /** Milliseconds since the epoch. */
  mtime: number | null;
  /** Absolute path on disk. */
  path: string;
  /** The folder it's in, home shown as `~`. */
  location: string;
  workspace_id: number | null;
  tags: string[];
  pinned: boolean;
  missing_since: string | null;
  /** Whether its folder can be reached right now. */
  online: boolean;
};

/** Every field that is set narrows the list. */
export type FileFilter = {
  workspace_id?: number;
  root_id?: number;
  /** With root_id: only files directly in this folder ("" = the root). */
  rel_dir?: string;
  category?: Category;
  tag?: string;
  /** Text in the file name or path. */
  query?: string;
  pinned?: boolean;
  hide_missing?: boolean;
};

export type SortKey = "name" | "modified" | "size" | "location";
export type FileSort = { key: SortKey; desc: boolean };

/** A folder and how many files sit directly in it. */
export type DirCount = {
  root_id: number;
  rel_dir: string;
  count: number;
  /** Of those, how many are missing. */ missing: number;
};

export type FilePage = { total: number; rows: FileRow[] };

export type Facets = {
  total: number;
  /** Of those, how many can't be found right now. */
  missing: number;
  categories: { category: Category; count: number }[];
};

export type LinkedFolder = {
  id: number;
  workspace_id: number;
  root_id: number;
  /** Empty for the whole root. */
  rel_dir: string;
  path: string;
  display_path: string;
  file_count: number;
};

export type DeleteImpact = {
  tasks: number;
  notes: number;
  scripts: number;
  folders: number;
};

export type TagCount = { name: string; count: number };

export type SearchKind = "files" | "folders" | "scripts" | "tasks" | "notes";

/** Every field that is set narrows the search. */
export type SearchScope = {
  kind?: SearchKind;
  workspace_id?: number;
  include_archived?: boolean;
};

export type ScriptHit = {
  id: number;
  name: string;
  runtime: string;
  workspace_id: number | null;
  /** The script's file, home shown as `~`. Null for a saved command. */
  location: string | null;
};

export type TaskStatus = "todo" | "in_progress" | "done";

/** 1 = Low, 2 = Medium, 3 = High. */
export type Priority = 1 | 2 | 3;

export type Task = {
  id: number;
  title: string;
  status: TaskStatus;
  priority: Priority;
  /** Every task belongs to a workspace. */
  workspace_id: number;
  /** `YYYY-MM-DD` */
  due: string | null;
  /** `HH:MM` (24-hour, local), only with a due date. */
  due_time: string | null;
  notes: string | null;
  /** The place inside its status. */
  sort: number;
  created_at: string;
  updated_at: string;
};

export type NewTask = {
  title: string;
  priority?: Priority;
  workspace_id: number;
  due?: string | null;
  due_time?: string | null;
  notes?: string | null;
};

/** Only the fields present change; `null` clears a nullable one. */
export type TaskPatch = Partial<Omit<NewTask, "title">> & {
  title?: string;
  status?: TaskStatus;
};
// `workspace_id` moves the task to another workspace; it can't be cleared.

export type NoteKind = "markdown" | "diagram";

/** A diagram's `body` is an Excalidraw scene as JSON. */
export type Note = {
  id: number;
  title: string;
  kind: NoteKind;
  body: string;
  /** The workspace it belongs to. */
  workspace_id: number;
  created_at: string;
  updated_at: string;
};

/** A note without its body; `preview` is the first words of a Markdown note. */
export type NoteSummary = Omit<Note, "body"> & { preview: string };

export type NewNote = {
  title: string;
  kind: NoteKind;
  body?: string;
  workspace_id: number;
};
/** `workspace_id` moves the note to another workspace; leaving it out keeps it. */
export type NotePatch = {
  title?: string;
  body?: string;
  workspace_id?: number;
};

export type TaskHit = {
  id: number;
  title: string;
  status: TaskStatus;
  /** `YYYY-MM-DD` */
  due: string | null;
  /** `HH:MM` (24-hour, local), only with a due date. */
  due_time: string | null;
  workspace_id: number | null;
};

export type NoteHit = {
  id: number;
  title: string;
  kind: NoteKind;
  workspace_id: number | null;
  updated_at: string;
};

/** A folder whose own name matches; `rel_dir` is empty for an added folder. */
export type FolderHit = {
  root_id: number;
  rel_dir: string;
  name: string;
  path: string;
  location: string;
  online: boolean;
};

export type SearchResults = {
  files: FileRow[];
  folders: FolderHit[];
  scripts: ScriptHit[];
  tasks: TaskHit[];
  notes: NoteHit[];
  /** Matches left out because their workspace is archived. */
  archived_matches: number;
};

// Scripts

export type Runtime = "python" | "node" | "shell" | "powershell" | "command";
export type Platform = "mac" | "windows";
export type Param = { name: string; default: string | null };

/** One file of a script; a script can have one per platform. */
export type Variant = {
  file_id: number;
  runtime: Runtime;
  path: string;
  location: string;
  platforms: Platform[];
  missing: boolean;
};

export type RunStatus =
  "running" | "ok" | "failed" | "stopped" | "timeout" | "error" | "interrupted";

export type RunSummary = {
  id: number;
  started_at: string;
  ended_at: string | null;
  exit_code: number | null;
  status: RunStatus;
  duration_ms: number | null;
  runtime: string | null;
  message: string | null;
};

export type Script = {
  id: number;
  name: string;
  runtime: Runtime;
  workspace_id: number | null;
  /** What the header said for @workspace when no workspace matched it. */
  workspace_hint: string | null;
  confirm: boolean;
  platforms: Platform[];
  params: Param[];
  secrets: string[];
  /** Files, best for this computer first. Empty for a saved command. */
  variants: Variant[];
  command: string | null;
  available: boolean;
  unavailable_reason: string | null;
  problems: string[];
  last_run: RunSummary | null;
};

export type IgnoredScript = {
  root_id: number;
  rel_path: string;
  name: string;
  location: string;
};

export type BackupInfo = {
  workspaces: number;
  tasks: number;
  notes: number;
  folders: number;
};

export type ScriptSource = { text: string; truncated: boolean };

export type ScriptFolder = {
  id: number;
  root_id: number;
  rel_dir: string;
  path: string;
  display_path: string;
  script_count: number;
};

export type CommandInput = {
  name: string;
  command: string;
  workspace_id?: number | null;
  params?: Param[];
  secrets?: string[];
  confirm?: boolean;
  platforms?: Platform[] | null;
};

export type RunEvent =
  | {
      kind: "started";
      run_id: number;
      script_id: number;
      runtime: Runtime;
      command_line: string;
    }
  | { kind: "stdout"; text: string }
  | { kind: "stderr"; text: string }
  | {
      kind: "exit";
      run_id: number;
      status: RunStatus;
      exit_code: number | null;
      duration_ms: number;
      message: string | null;
    };

export type SecretStatus = { name: string; set: boolean };
export type SyncStats = {
  scripts: number;
  added: number;
  removed: number;
  headers_read: number;
};

// Organizer

export type Rule = {
  id: number;
  pattern: string;
  workspace_id: number | null;
  category: Category | null;
  priority: number;
  /** A saved template used for the files this rule matches. */
  template_id: number | null;
};
export type RuleInput = Omit<Rule, "id">;

/** A named template, kept in the library so rules and workspaces can share it. */
export type SavedTemplate = {
  id: number;
  name: string;
  pattern: string;
  used_by: number;
};
export type TemplateInput = { name: string; pattern: string };

export type OrganizeScope = {
  root_id?: number | null;
  workspace_id?: number | null;
};
export type Change = "move" | "rename" | "move_rename";

export type PlanItem = {
  file_id: number;
  root_id: number;
  /** Paths relative to the folder. */
  from: string;
  to: string;
  change: Change;
  /** The name was taken, so a number was added. */
  numbered: boolean;
  workspace_id: number;
  /** A rule chose the workspace; Apply labels the file with it. */
  by_rule: boolean;
  mtime: number | null;
  size: number;
  quick_hash: string | null;
};

export type Plan = {
  template: string;
  items: PlanItem[];
  moves: number;
  renames: number;
  conflicts: number;
  /** Left where they are: nothing gives them a workspace. */
  unassigned: number;
  in_place: number;
};

export type Skipped = { path: string; reason: string };
export type ApplyReport = {
  batches: number[];
  done: number;
  skipped: Skipped[];
};
export type UndoReport = {
  restored: number;
  skipped: Skipped[];
  complete: boolean;
};

export type Batch = {
  id: number;
  root_id: number;
  root_name: string;
  created_at: string;
  template: string | null;
  /** "applied" while any of its moves can still be undone. */
  status: "applied" | "undone";
  undone_at: string | null;
  moved: number;
  undone: number;
};

export type Settings = {
  /** Days a missing file's row, with its tags and workspace, is kept. */
  missing_days: number;
  /** 0 means no limit. */
  script_timeout_secs: number;
  /** Tauri accelerator, like CommandOrControl+Shift+K. Empty when off. */
  global_shortcut: string;
  /** The getting-started tour was shown, and whether it was finished. */
  tour_seen: boolean;
  tour_done: boolean;
};

export const api = {
  appInfo: () => call<AppInfo>("app_info"),
  mcpStatus: () => call<McpClient[]>("mcp_status"),

  workspaceList: () => call<Workspace[]>("workspace_list"),
  workspaceCreate: (input: NewWorkspace) =>
    call<Workspace>("workspace_create", { input }),
  workspaceUpdate: (id: number, patch: WorkspacePatch) =>
    call<Workspace>("workspace_update", { id, patch }),
  workspaceSetTemplate: (id: number, templateId: number | null) =>
    call<Workspace>("workspace_set_template", { id, templateId }),
  workspaceArchive: (id: number) =>
    call<Workspace>("workspace_archive", { id }),
  workspaceUnarchive: (id: number) =>
    call<Workspace>("workspace_unarchive", { id }),
  /** What deleting the workspace would take with it, for the confirmation. */
  workspaceDeleteImpact: (id: number) =>
    call<DeleteImpact>("workspace_delete_impact", { id }),
  /** Removes the workspace with its tasks, notes and scripts, and the folders only it had. */
  workspaceDelete: (id: number) => call<void>("workspace_delete", { id }),
  /** Saves a workspace's own ignore list; the folders linked to it are rescanned. */
  workspaceSetIgnore: (id: number, patterns: string[]) =>
    call<Workspace>("workspace_set_ignore", { id, patterns }),

  rootList: () => call<Root[]>("root_list"),
  /** Forgets the folder's metadata. Nothing on disk changes. */
  rootRemove: (id: number) => call<void>("root_remove", { id }),
  rootSetMode: (id: number, mode: RootMode) =>
    call<Root>("root_set_mode", { id, mode }),
  rootRescan: (id: number) => call<void>("root_rescan", { id }),
  indexStatus: () => call<IndexStatus[]>("index_status"),

  ignoreGet: () => call<string[]>("ignore_get"),
  ignoreSet: (patterns: string[]) => call<string[]>("ignore_set", { patterns }),
  ignoreDefaults: () => call<string[]>("ignore_defaults"),
  /** Ignores one file or folder by full path and rescans its folder. */
  ignoreAddPath: (path: string) => call<string[]>("ignore_add_path", { path }),

  filesQuery: (
    filter: FileFilter,
    sort: FileSort,
    offset: number,
    limit: number,
  ) => call<FilePage>("files_query", { filter, sort, offset, limit }),
  filesDirs: (filter: FileFilter) => call<DirCount[]>("files_dirs", { filter }),
  filesFacets: (filter: FileFilter) => call<Facets>("files_facets", { filter }),
  /** Opens with the default app. Fails for missing files and offline folders. */
  fileOpen: (id: number) => call<void>("file_open", { id }),
  fileReveal: (id: number) => call<void>("file_reveal", { id }),
  /** Opens a terminal in the folder the file is in. */
  fileOpenTerminal: (id: number) => call<void>("file_open_terminal", { id }),
  /** Opens a folder inside an added folder in Finder or Explorer. */
  folderOpen: (rootId: number, relDir: string) =>
    call<void>("folder_open", { rootId, relDir }),
  folderReveal: (rootId: number, relDir: string) =>
    call<void>("folder_reveal", { rootId, relDir }),
  fileAssignWorkspace: (ids: number[], workspaceId: number | null) =>
    call<number>("file_assign_workspace", { ids, workspaceId }),
  /** Links the folder (or unlinks it with null) and labels the files in it. */
  folderAssignWorkspace: (
    rootId: number,
    relDir: string,
    workspaceId: number | null,
  ) => call<number>("folder_assign_workspace", { rootId, relDir, workspaceId }),
  workspaceFolders: (id: number) =>
    call<LinkedFolder[]>("workspace_folders", { id }),
  /** Adds the folder as a new root first when it isn't inside one. */
  workspaceLinkFolder: (id: number, path: string) =>
    call<LinkedFolder>("workspace_link_folder", { id, path }),
  workspaceUnlinkFolder: (linkId: number) =>
    call<number>("workspace_unlink_folder", { linkId }),

  tagAdd: (ids: number[], name: string) =>
    call<string>("tag_add", { ids, name }),
  tagRemove: (ids: number[], name: string) =>
    call<void>("tag_remove", { ids, name }),
  tagList: () => call<TagCount[]>("tag_list"),

  pinAdd: (fileId: number) => call<void>("pin_add", { fileId }),
  pinRemove: (fileId: number) => call<void>("pin_remove", { fileId }),
  /** Drops missing files from Qorvii (their tags, pin and workspace too); returns how many. Nothing on disk changes. */
  fileForget: (ids: number[]) => call<number>("file_forget", { ids }),
  /** Forgets every missing file, in one folder or, without `rootId`, in all. */
  filesForgetMissing: (rootId: number | null = null) =>
    call<number>("files_forget_missing", { rootId }),
  /** Forgets the missing files in a folder and below (`relDir` empty: the whole added folder). */
  filesForgetFolder: (rootId: number, relDir: string) =>
    call<number>("files_forget_folder", { rootId, relDir }),
  /** Forgets every missing file a filter matches (category ignored); returns how many. */
  filesForgetMatching: (filter: FileFilter) =>
    call<number>("files_forget_matching", { filter }),
  pinList: () => call<FileRow[]>("pin_list"),

  search: (q: string, scope: SearchScope) =>
    call<SearchResults>("search", { q, scope }),

  taskList: () => call<Task[]>("task_list"),
  taskCreate: (input: NewTask) => call<Task>("task_create", { input }),
  taskUpdate: (id: number, patch: TaskPatch) =>
    call<Task>("task_update", { id, patch }),
  taskDelete: (id: number) => call<void>("task_delete", { id }),
  /** Deletes every Done task of a workspace; returns how many. */
  taskClearDone: (workspaceId: number) =>
    call<number>("task_clear_done", { workspaceId }),
  taskReorder: (status: TaskStatus, ids: number[]) =>
    call<void>("task_reorder", { status, ids }),
  noteList: () => call<NoteSummary[]>("note_list"),
  noteGet: (id: number) => call<Note>("note_get", { id }),
  noteCreate: (input: NewNote) => call<Note>("note_create", { input }),
  noteUpdate: (id: number, patch: NotePatch) =>
    call<Note>("note_update", { id, patch }),
  noteDelete: (id: number) => call<void>("note_delete", { id }),
  /** Writes an exported note to the path the user picked in the save dialog. */
  noteExport: (path: string, contents: string) =>
    call<void>("note_export", { path, contents }),
  /** What a backup file holds; fails if it isn't a Qorvii backup. */
  dbBackupInspect: (path: string) =>
    call<BackupInfo>("db_backup_inspect", { path }),
  /** Gets a backup ready to replace everything at the next start. */
  dbRestoreStage: (path: string) =>
    call<BackupInfo>("db_restore_stage", { path }),
  /** Saves a copy of the whole database to a .db file. */
  dbBackup: (path: string) => call<void>("db_backup", { path }),
  noteExportFile: (path: string, base64: string) =>
    call<void>("note_export_file", { path, base64 }),

  scriptList: (workspaceId: number | null = null) =>
    call<Script[]>("script_list", { workspaceId }),
  /** The text of one file of a script (cut at 256 KB), to show it before running. */
  /** Stops offering a script. Its file stays where it is. */
  scriptIgnore: (id: number) => call<void>("script_ignore", { id }),
  scriptIgnored: (workspaceId: number) =>
    call<IgnoredScript[]>("script_ignored", { workspaceId }),
  scriptUnignore: (rootId: number, relPath: string) =>
    call<void>("script_unignore", { rootId, relPath }),
  /** Saves text into a script's file, in place. */
  scriptSaveSource: (fileId: number, text: string) =>
    call<void>("script_save_source", { fileId, text }),
  scriptSource: (fileId: number) =>
    call<ScriptSource>("script_source", { fileId }),
  scriptRuns: (id: number) => call<RunSummary[]>("script_runs", { id }),
  /** A run's saved output. Lines starting `[stderr] ` came on stderr. */
  scriptRunLog: (runId: number) => call<string>("script_run_log", { runId }),
  /** Starts a run; returns its id. Output arrives on `onEvent`. */
  scriptRun: (
    id: number,
    values: Record<string, string>,
    onEvent: (e: RunEvent) => void,
  ) => {
    const channel = new Channel<RunEvent>();
    channel.onmessage = onEvent;
    return call<number>("script_run", { id, values, onEvent: channel });
  },
  scriptStop: (runId: number) => call<void>("script_stop", { runId }),
  scriptActive: () =>
    call<{ run_id: number; script_id: number }[]>("script_active"),
  scriptFolderList: () => call<ScriptFolder[]>("script_folder_list"),
  scriptFolderAdd: (path: string, workspaceId: number) =>
    call<ScriptFolder>("script_folder_add", { path, workspaceId }),
  scriptFolderRemove: (id: number) =>
    call<void>("script_folder_remove", { id }),
  scriptRefresh: () => call<SyncStats>("script_refresh"),
  commandCreate: (input: CommandInput) =>
    call<Script>("command_create", { input }),
  commandUpdate: (id: number, input: CommandInput) =>
    call<Script>("command_update", { id, input }),
  commandDelete: (id: number) => call<void>("command_delete", { id }),
  secretStatus: (scriptId: number) =>
    call<SecretStatus[]>("secret_status", { scriptId }),
  secretSet: (scriptId: number, name: string, value: string) =>
    call<void>("secret_set", { scriptId, name, value }),
  secretDelete: (scriptId: number, name: string) =>
    call<void>("secret_delete", { scriptId, name }),
  ruleList: () => call<Rule[]>("rule_list"),
  ruleCreate: (input: RuleInput) => call<Rule>("rule_create", { input }),
  ruleUpdate: (id: number, input: RuleInput) =>
    call<Rule>("rule_update", { id, input }),
  ruleDelete: (id: number) => call<void>("rule_delete", { id }),
  templateList: () => call<SavedTemplate[]>("template_list"),
  templateCreate: (input: TemplateInput) =>
    call<SavedTemplate>("template_create", { input }),
  templateUpdate: (id: number, input: TemplateInput) =>
    call<SavedTemplate>("template_update", { id, input }),
  templateDelete: (id: number) => call<void>("template_delete", { id }),
  organizeTemplate: () => call<string>("organize_template"),
  /** Where each file would go. Nothing on disk changes. */
  organizePlan: (scope: OrganizeScope, template: string | null) =>
    call<Plan>("organize_plan", { scope, template }),
  organizeApply: (items: PlanItem[], template: string) =>
    call<ApplyReport>("organize_apply", { items, template }),
  organizeBatches: (rootId: number | null) =>
    call<Batch[]>("organize_batches", { rootId }),
  organizeUndo: (batchId: number) =>
    call<UndoReport>("organize_undo", { batchId }),
  syncStatus: () => call<SyncStatus>("sync_status"),
  syncSetFolder: (path: string | null) =>
    call<SyncStatus>("sync_set_folder", { path }),
  syncNow: () => call<SyncReport | null>("sync_now"),
  settingsGet: () => call<Settings>("settings_get"),
  settingsSet: (patch: Partial<Settings>) =>
    call<Settings>("settings_set", { patch }),
};
