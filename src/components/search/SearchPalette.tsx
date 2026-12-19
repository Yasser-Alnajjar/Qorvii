import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { matchPath, useLocation, useNavigate } from "react-router";
import {
  api,
  type FileRow,
  type FolderHit,
  type NoteHit,
  type ScriptHit,
  type SearchKind,
  type SearchScope,
  type TaskHit,
  type Workspace,
} from "../../lib/api";
import { useWorkspaces } from "../../lib/queries";
import { closeSearch, openSearch, isMac, modKey, MOD, useSearch, useSearchOpen } from "../../lib/search";
import { copyPath, fail, openFile, openFileFolder, revealFile } from "../../lib/fileActions";
import { extBadge } from "../../lib/files";
import { formatDue, formatDueAt } from "../../lib/dates";
import { plural, timeAgo } from "../../lib/format";
import { toast } from "../../lib/toast";
import { CodeIcon, DiagramIcon, FolderIcon, NoteIcon, SearchIcon } from "../icons";
import { StatusIcon } from "../tasks/StatusIcon";
import { STATUS_LABELS } from "../../lib/tasks";

import { t, tc } from "../../i18n";
type Item =
  | { type: "file"; key: string; file: FileRow }
  | { type: "folder"; key: string; folder: FolderHit }
  | { type: "script"; key: string; script: ScriptHit }
  | { type: "task"; key: string; task: TaskHit }
  | { type: "note"; key: string; note: NoteHit };

const KINDS: { kind: SearchKind | undefined; label: string }[] = [
  { kind: undefined, label: t("Everything") },
  { kind: "files", label: t("Files") },
  { kind: "folders", label: t("Folders") },
  { kind: "scripts", label: t("Scripts") },
  { kind: "tasks", label: t("Tasks") },
  { kind: "notes", label: t("Notes") },
];

/** The ⌘K palette. Rendered once in the shell; open state lives in lib/search. */
export function SearchPalette() {
  const open = useSearchOpen();
  return open ? <Palette /> : null;
}

// Kept between openings, like the last query in Spotlight.
let lastQuery = "";
// A query handed in by `searchFor` keeps the caret at its end; a reopened
// palette selects the old query so typing replaces it.
let typedIn = false;

/** Opens the palette with `q` already typed. */
export function searchFor(q: string) {
  lastQuery = q;
  typedIn = true;
  openSearch();
}

function Palette() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const workspaces = useWorkspaces();

  const here = matchPath("/workspaces/:id/*", location.pathname);
  const hereWs = workspaces.data?.find((w) => w.id === Number(here?.params.id));

  const [q, setQ] = useState(lastQuery);
  const [kind, setKind] = useState<SearchKind | undefined>(undefined);
  const [wsOnly, setWsOnly] = useState(false);
  const [archived, setArchived] = useState(false);
  const [active, setActive] = useState(0);

  const scope: SearchScope = {
    kind,
    workspace_id: wsOnly && hereWs ? hereWs.id : undefined,
    // Searching inside an archived workspace means wanting its things.
    include_archived: archived || (wsOnly && !!hereWs?.archived),
  };
  const deferred = useDeferredValue(q);
  const results = useSearch(deferred, scope);
  const data = deferred.trim() ? results.data : undefined;

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    return [
      ...data.files.map((file) => ({ type: "file" as const, key: `f${file.id}`, file })),
      ...data.folders.map((folder) => ({ type: "folder" as const, key: folderKey(folder), folder })),
      ...data.scripts.map((script) => ({ type: "script" as const, key: `s${script.id}`, script })),
      ...data.tasks.map((task) => ({ type: "task" as const, key: `t${task.id}`, task })),
      ...data.notes.map((note) => ({ type: "note" as const, key: `n${note.id}`, note })),
    ];
  }, [data]);

  const wsById = useMemo(
    () => new Map((workspaces.data ?? []).map((w) => [w.id, w])),
    [workspaces.data],
  );

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    const el = input.current;
    if (typedIn) el?.setSelectionRange(el.value.length, el.value.length);
    else el?.select();
    // Cleared after dev StrictMode's second run of this effect.
    const t = window.setTimeout(() => (typedIn = false));
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    lastQuery = q;
  }, [q]);

  // A new result list starts at the top.
  const [shown, setShown] = useState(data);
  if (shown !== data) {
    setShown(data);
    setActive(0);
  }

  useLayoutEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function run(item: Item | undefined, how: "open" | "folder" | "reveal" | "copy") {
    if (!item) return;
    if (item.type === "file") {
      if (how === "copy") return void copyPath(item.file);
      closeSearch();
      if (how === "folder") void openFileFolder(item.file);
      else void (how === "reveal" ? revealFile(item.file) : openFile(item.file));
      return;
    }
    if (item.type === "folder") {
      const { root_id, rel_dir, path } = item.folder;
      if (how === "copy") {
        void navigator.clipboard.writeText(path).then(() => toast(t("Path copied")), fail);
        return;
      }
      closeSearch();
      const p = how === "reveal" ? api.folderReveal(root_id, rel_dir) : api.folderOpen(root_id, rel_dir);
      void p.catch(fail);
      return;
    }
    if (how === "copy") {
      const text = item.type === "script" ? item.script.location : null;
      if (text) void navigator.clipboard.writeText(text).then(() => toast(t("Path copied")));
      return;
    }
    closeSearch();
    if (item.type === "script") {
      navigate("/scripts", { state: { scriptId: item.script.id } });
    } else if (item.type === "note") {
      navigate("/notes", { state: { openNote: item.note.id } });
    } else {
      navigate("/tasks", { state: { focusTask: item.task.id } });
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const n = items.length;
    if (e.key === "ArrowDown" || (e.key === "n" && e.ctrlKey)) {
      e.preventDefault();
      if (n) setActive((a) => (a + 1) % n);
    } else if (e.key === "ArrowUp" || (e.key === "p" && e.ctrlKey)) {
      e.preventDefault();
      if (n) setActive((a) => (a - 1 + n) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(items[active], modKey(e) ? "reveal" : e.altKey ? "folder" : "open");
    } else if (e.key.toLowerCase() === "c" && modKey(e)) {
      // Copy the text when some is selected; otherwise the path.
      const el = input.current;
      if (el && el.selectionStart !== el.selectionEnd) return;
      e.preventDefault();
      run(items[active], "copy");
    }
  }

  const hasQuery = deferred.trim().length > 0;
  let index = 0;
  const row = (item: Item, children: React.ReactNode, faded = false) => {
    const i = index++;
    return (
      <div
        key={item.key}
        role="option"
        id={`search-${item.key}`}
        aria-selected={i === active}
        data-index={i}
        className={`search-row${i === active ? " active" : ""}${faded ? " faded" : ""}`}
        onMouseMove={() => i !== active && setActive(i)}
        onClick={(e) => run(item, modKey(e) ? "reveal" : e.altKey ? "folder" : "open")}
      >
        {children}
      </div>
    );
  };

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label={t("Search")}
      onClose={closeSearch}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSearch();
      }}
    >
      <label className="palette-input">
        <SearchIcon size={18} />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("Search files, scripts, tasks and notes")}
          aria-label={t("Search")}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls="search-results"
          aria-activedescendant={items[active] ? `search-${items[active].key}` : undefined}
          spellCheck={false}
          autoComplete="off"
        />
        <kbd>{t("esc")}</kbd>
      </label>

      <div className="palette-filters" role="group" aria-label={t("Filters")}>
        {KINDS.map((k) => (
          <button
            key={k.label}
            className={kind === k.kind ? "chip active" : "chip"}
            aria-pressed={kind === k.kind}
            onClick={() => {
              setKind(k.kind);
              input.current?.focus();
            }}
          >
            {k.label}
          </button>
        ))}
        {hereWs && (
          <button
            className={wsOnly ? "chip active" : "chip"}
            aria-pressed={wsOnly}
            title={t("Only {name}", { name: hereWs.name })}
            onClick={() => {
              setWsOnly((v) => !v);
              input.current?.focus();
            }}
          >
            <span className="ws-dot" style={{ background: hereWs.color ?? "var(--muted)" }} />
            {hereWs.name}
          </button>
        )}
        <button
          className={archived ? "chip active" : "chip dashed"}
          aria-pressed={archived}
          onClick={() => {
            setArchived((v) => !v);
            input.current?.focus();
          }}
        >
          {archived ? t("Archived included") : t("+ Archived")}
        </button>
      </div>

      <div className="palette-results" id="search-results" role="listbox" ref={list}>
        {!hasQuery && (
          <p className="palette-note">{t("Type to search file names, paths, tags, scripts, tasks and notes.")}</p>
        )}
        {results.isError && hasQuery && (
          <p className="palette-note err">{results.error.message}</p>
        )}
        {data && data.files.length > 0 && (
          <Group title={t("Files")}>
            {data.files.map((f) =>
              row(
                { type: "file", key: `f${f.id}`, file: f },
                <>
                  <span className="ext-badge mono">{extBadge(f)}</span>
                  <span className="search-name">{f.name}</span>
                  <span className="search-path mono">{f.location}</span>
                  <WsLabel ws={f.workspace_id ? wsById.get(f.workspace_id) : undefined} />
                  <button
                    className="search-folder-btn"
                    title={t("Open the folder ({key})", { key: isMac ? "⌥↵" : "Alt+↵" })}
                    aria-label={t("Open the folder {name} is in", { name: f.name })}
                    onClick={(e) => {
                      e.stopPropagation();
                      run({ type: "file", key: `f${f.id}`, file: f }, "folder");
                    }}
                  >
                    <FolderIcon size={15} />
                  </button>
                </>,
                !f.online || !!f.missing_since,
              ),
            )}
          </Group>
        )}
        {data && data.folders.length > 0 && (
          <Group title={t("Folders")}>
            {data.folders.map((d) =>
              row(
                { type: "folder", key: folderKey(d), folder: d },
                <>
                  <FolderIcon size={16} className="search-icon" />
                  <span className="search-name">{d.name}</span>
                  <span className="search-path mono">{d.location}</span>
                </>,
                !d.online,
              ),
            )}
          </Group>
        )}
        {data && data.scripts.length > 0 && (
          <Group title={t("Scripts")}>
            {data.scripts.map((s) =>
              row(
                { type: "script", key: `s${s.id}`, script: s },
                <>
                  <CodeIcon size={16} className="search-icon" />
                  <span className="search-name">{s.name}</span>
                  <span className="search-path mono">{s.location ?? t("Saved command")}</span>
                  <WsLabel ws={s.workspace_id ? wsById.get(s.workspace_id) : undefined} />
                </>,
              ),
            )}
          </Group>
        )}
        {data && data.tasks.length > 0 && (
          <Group title={t("Tasks")}>
            {data.tasks.map((t) =>
              row(
                { type: "task", key: `t${t.id}`, task: t },
                <>
                  <span className={t.status === "todo" ? "search-icon" : "search-icon acc"}>
                    <StatusIcon status={t.status} size={18} />
                  </span>
                  <span className={t.status === "done" ? "search-name done" : "search-name"}>
                    {t.title}
                  </span>
                  <span className="search-meta">
                    {STATUS_LABELS[t.status]}
                    {t.due && ` · ${t.due_time ? formatDueAt(t.due, t.due_time) : formatDue(t.due)}`}
                  </span>
                </>,
              ),
            )}
          </Group>
        )}
        {data && data.notes.length > 0 && (
          <Group title={t("Notes")}>
            {data.notes.map((n) =>
              row(
                { type: "note", key: `n${n.id}`, note: n },
                <>
                  {n.kind === "diagram" ? (
                    <DiagramIcon size={16} className="search-icon" />
                  ) : (
                    <NoteIcon size={16} className="search-icon" />
                  )}
                  <span className="search-name">{n.title}</span>
                  <span className="search-meta">{timeAgo(n.updated_at)}</span>
                  <WsLabel ws={n.workspace_id ? wsById.get(n.workspace_id) : undefined} />
                </>,
              ),
            )}
          </Group>
        )}
        {data && items.length === 0 && (
          <p className="palette-note">{t("Nothing matches “{trim}”.", { trim: deferred.trim() })}</p>
        )}
        {data && data.archived_matches > 0 && (
          <p className="palette-note">
            {t("{matches} in archived workspaces.", { matches: plural(data.archived_matches, "more match", "more matches") })}{" "}
            <button className="link-button" onClick={() => setArchived(true)}>
              {t("Turn on Archived")}</button>{" "}
            {t("to see them.")}
          </p>
        )}
      </div>

      <footer className="palette-footer">
        <span>
          <kbd>↑ ↓</kbd> {" "}{tc("palette", "move")}
        </span>
        <span>
          <kbd>↵</kbd> {" "}{t("open")}
        </span>
        <span>
          <kbd>{isMac ? "⌥↵" : t("Alt+↵")}</kbd> {" "}{t("open folder")}
        </span>
        <span>
          <kbd>{isMac ? "⌘↵" : t("Ctrl+↵")}</kbd> {isMac ? t("show in Finder") : t("show in Explorer")}
        </span>
        <span>
          <kbd>{MOD}C</kbd> {" "}{t("copy path")}
        </span>
      </footer>
    </dialog>
  );
}

function folderKey(d: FolderHit) {
  return `d${d.root_id}:${d.rel_dir}`;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <div className="search-group">{title}</div>
      {children}
    </div>
  );
}

function WsLabel({ ws }: { ws: Workspace | undefined }) {
  if (!ws) return null;
  return (
    <span className="search-ws">
      <span className="ws-dot" style={{ background: ws.color ?? "var(--muted)" }} />
      {ws.name}
    </span>
  );
}
