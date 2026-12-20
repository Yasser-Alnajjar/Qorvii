import { useState, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Settings } from "../lib/api";
import { queryKeys, useAppInfo } from "../lib/queries";
import { isMac } from "../lib/search";
import { toast } from "../lib/toast";
import {
  activeTheme,
  useThemePref,
  useThemes,
  type ThemePref,
} from "../app/theme";
import {
  LEAD_MINUTE_OPTIONS,
  leadMinutesLabel,
  MAX_LEAD_DAYS,
  useAlertPrefs,
} from "../lib/deadlines";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IgnoreEditor } from "../components/IgnoreEditor";
import { AiToolsCard } from "../components/AiToolsCard";
import { SyncCard } from "../components/SyncCard";
import { BackupCard } from "../components/BackupCard";
import { startTour } from "../lib/tour";
import { checkForUpdate, installUpdate, useUpdateState } from "../lib/updater";

import { t, setLangPref, useLangPref, type LangPref } from "../i18n";
import { PageTitle } from "../components/PageTitle";
const DEFAULT_SHORTCUT = "CommandOrControl+Shift+K";

function useSettings() {
  return useQuery({ queryKey: queryKeys.settings, queryFn: api.settingsGet });
}

function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.settingsSet,
    onSuccess: (s) => qc.setQueryData(queryKeys.settings, s),
  });
}

/** `CommandOrControl+Shift+K` as this computer shows it: ⌘⇧K or Ctrl+Shift+K. */
function shortcutLabel(s: string) {
  if (!s) return t("Off");
  const parts = s.split("+");
  if (!isMac)
    return parts
      .map((p) => (/^(CommandOrControl|CmdOrCtrl)$/i.test(p) ? "Ctrl" : p))
      .join("+");
  const sym: Record<string, string> = {
    commandorcontrol: "⌘",
    cmdorctrl: "⌘",
    command: "⌘",
    cmd: "⌘",
    control: "⌃",
    ctrl: "⌃",
    shift: "⇧",
    alt: "⌥",
  };
  return parts.map((p) => sym[p.toLowerCase()] ?? p).join("");
}

/** A key press as an accelerator, or null while only modifiers are down. */
function accelerator(e: KeyboardEvent): string | null {
  const code = e.code;
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^F\d{1,2}$/.test(code)) key = code;
  else if (code === "Space") key = "Space";
  else if (
    [
      "Comma",
      "Period",
      "Slash",
      "Semicolon",
      "Quote",
      "BracketLeft",
      "BracketRight",
      "Backquote",
      "Minus",
      "Equal",
    ].includes(code)
  )
    key = e.key.length === 1 ? e.key : null;
  if (!key) return null;
  const mods: string[] = [];
  if (isMac ? e.metaKey : e.ctrlKey) mods.push("CommandOrControl");
  if (isMac && e.ctrlKey) mods.push("Control");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  return mods.length ? [...mods, key].join("+") : null;
}

type SettingsTab = "general" | "files" | "tasks" | "ai";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "general", label: t("General") },
  { id: "files", label: t("Files") },
  { id: "tasks", label: t("Tasks and scripts") },
  { id: "ai", label: t("AI tools") },
];

export function SettingsPage() {
  const settings = useSettings();
  const info = useAppInfo();
  // The tab lives in the address, so Back and a reload keep it.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((x) => x.id === params.get("tab"))?.id ?? "general";
  const pick = (id: SettingsTab) =>
    setParams(id === "general" ? {} : { tab: id }, { replace: true });

  const settingsError = settings.isError ? (
    <p className="form-error">{settings.error.message}</p>
  ) : null;

  return (
    <>
      <header className="page-header">
        <PageTitle>{t("Settings")}</PageTitle>
        <p>
          {t(
            "Saved on this computer only, apart from what you choose to sync.",
          )}
        </p>
      </header>
      <div className="page-body folder-body settings-body">
        <div
          className="segmented settings-tabs"
          role="tablist"
          aria-label={t("Settings")}
        >
          {TABS.map((x) => (
            <button
              key={x.id}
              id={`settings-tab-${x.id}`}
              role="tab"
              aria-selected={tab === x.id}
              aria-controls="settings-panel"
              className={tab === x.id ? "active" : undefined}
              onClick={() => pick(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>

        <div
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${tab}`}
          className="settings-panel"
        >
          {tab === "general" && (
            <>
              <section className="card">
                <h2>{t("Getting started")}</h2>
                <p className="card-intro">
                  {t(
                    "A short tour of the window, step by step: adding a folder, workspaces, search, tasks and notes.",
                  )}
                </p>
                <button className="btn" onClick={startTour}>
                  {t("Replay the tour")}
                </button>
              </section>
              <Appearance />
              {settingsError}
              {settings.data && (
                <ShortcutCard current={settings.data.global_shortcut} />
              )}
              <SyncCard />
              <BackupCard />
              <UpdatesCard />
              {info.data && (
                <p className="muted settings-about">
                  {t("Qorvii")} {info.data.version} {t("· schema")}{" "}
                  {info.data.schema_version} ·{" "}
                  <span className="mono">{info.data.db_path}</span>
                </p>
              )}
            </>
          )}

          {tab === "files" && (
            <>
              <section className="card">
                <h2>{t("Organize")}</h2>
                <p className="card-intro">
                  {t(
                    "Rules give files a workspace and a category when Organize plans where they go.",
                  )}
                </p>
                <Link className="btn" to="/rules">
                  {t("Edit rules")}
                </Link>
              </section>
              <IgnoreEditor />
              {settingsError}
              {settings.data && (
                <NumberCard
                  title={t("Missing files")}
                  intro={t(
                    "When a file disappears, Qorvii keeps its workspace, tags and notes for a while in case it comes back, such as an unplugged disk or a sync that hasn't finished.",
                  )}
                  label={t("Keep for")}
                  unit={t("days")}
                  value={settings.data.missing_days}
                  min={1}
                  max={3650}
                  toPatch={(n) => ({ missing_days: n })}
                />
              )}
            </>
          )}

          {tab === "tasks" && (
            <>
              <DeadlineAlerts />
              {settingsError}
              {settings.data && (
                <NumberCard
                  title={t("Scripts")}
                  intro={t(
                    "A run that goes on longer than this is stopped, along with anything it started. 0 means no limit.",
                  )}
                  label={t("Stop after")}
                  unit={t("minutes")}
                  value={Math.round(settings.data.script_timeout_secs / 60)}
                  min={0}
                  max={7 * 24 * 60}
                  toPatch={(n) => ({ script_timeout_secs: n * 60 })}
                />
              )}
            </>
          )}

          {tab === "ai" && <AiToolsCard />}
        </div>
      </div>
    </>
  );
}

const THEMES: { value: ThemePref; label: string }[] = [
  { value: "light", label: t("Light") },
  { value: "system", label: t("System") },
  { value: "dark", label: t("Dark") },
];

// Each language is named in itself, so it can be found whatever the app shows now.
const LANGUAGES: { value: LangPref; label: string }[] = [
  { value: "system", label: t("System") },
  { value: "en", label: "English" },
  { value: "ar", label: "العربية" },
];

function Appearance() {
  const [theme, setTheme] = useThemePref();
  const lang = useLangPref();
  const current = activeTheme(useThemes());
  return (
    <section className="card">
      <h2>{t("Appearance")}</h2>
      <div className="settings-row">
        <span className="settings-label">{t("Mode")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("Mode")}>
          {THEMES.map((t) => (
            <button
              key={t.value}
              role="radio"
              aria-checked={theme === t.value}
              className={theme === t.value ? "active" : undefined}
              onClick={() => setTheme(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <span className="settings-label">{t("Language")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("Language")}>
          {LANGUAGES.map((l) => (
            <button
              key={l.value}
              role="radio"
              aria-checked={lang === l.value}
              className={lang === l.value ? "active" : undefined}
              onClick={() => lang !== l.value && setLangPref(l.value)}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <span className="settings-label">{t("Theme")}</span>
        <span className="theme-chip">
          {[current.colors.bg, current.colors.side, current.colors.accent].map(
            (c) => (
              <i key={c} style={{ background: c }} />
            ),
          )}
          {t(current.name)}
        </span>
        <Link className="btn" to="/settings/theme">
          {t("Choose or edit themes")}
        </Link>
      </div>
    </section>
  );
}

function ShortcutCard({ current }: { current: string }) {
  const save = useSaveSettings();
  const [recording, setRecording] = useState(false);

  const set = (s: string) =>
    save.mutate(
      { global_shortcut: s },
      {
        onSuccess: (r) =>
          toast(
            r.global_shortcut
              ? t("Search opens with {global_shortcut}", {
                  global_shortcut: shortcutLabel(r.global_shortcut),
                })
              : t("Shortcut turned off"),
          ),
      },
    );

  return (
    <section className="card">
      <h2>{t("Search shortcut")}</h2>
      <p className="card-intro">
        {t(
          "Opens Qorvii with search ready from any app. Inside Qorvii, {key} always works.",
          { key: isMac ? "⌘K" : "Ctrl+K" },
        )}
      </p>
      <div className="settings-row">
        <button
          className={recording ? "shortcut-box recording" : "shortcut-box"}
          onClick={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={(e) => {
            if (!recording) return;
            e.preventDefault();
            if (e.key === "Escape") {
              setRecording(false);
              return;
            }
            const acc = accelerator(e);
            if (acc) {
              setRecording(false);
              if (acc !== current) set(acc);
            }
          }}
          aria-label={t("Search shortcut. Click, then press the keys.")}
        >
          {recording ? (
            t("Press the keys…")
          ) : (
            <kbd>{shortcutLabel(current)}</kbd>
          )}
        </button>
        {current !== DEFAULT_SHORTCUT && (
          <button
            className="btn"
            onClick={() => set(DEFAULT_SHORTCUT)}
            disabled={save.isPending}
          >
            {t("Use {DEFAULT_SHORTCUT}", {
              DEFAULT_SHORTCUT: shortcutLabel(DEFAULT_SHORTCUT),
            })}
          </button>
        )}
        {current && (
          <button
            className="btn"
            onClick={() => set("")}
            disabled={save.isPending}
          >
            {t("Turn off")}
          </button>
        )}
      </div>
      {save.error && (
        <p className="form-error" role="alert">
          {save.error.message}
        </p>
      )}
    </section>
  );
}

function NumberCard({
  title,
  intro,
  label,
  unit,
  value,
  min,
  max,
  toPatch,
}: {
  title: string;
  intro: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  toPatch: (n: number) => Partial<Settings>;
}) {
  const save = useSaveSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value);
  const n = Number(text);
  const valid =
    text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max;

  function commit() {
    if (draft === null) return;
    if (!valid || n === value) {
      setDraft(null);
      return;
    }
    save.mutate(toPatch(n), {
      onSuccess: () => {
        setDraft(null);
        toast(t("{title}: saved", { title }));
      },
    });
  }

  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="card-intro">{intro}</p>
      <label className="settings-row">
        <span className="settings-label">{label}</span>
        <input
          className="input settings-number"
          type="number"
          min={min}
          max={max}
          value={text}
          onChange={(e) => {
            save.reset();
            setDraft(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          aria-invalid={!valid}
        />
        <span className="muted">{unit}</span>
      </label>
      {!valid && (
        <p className="form-error">
          {t("Use a whole number from {min} to {max}.", { min, max })}
        </p>
      )}
      {save.error && <p className="form-error">{save.error.message}</p>}
    </section>
  );
}

function DeadlineAlerts() {
  const [prefs, setPrefs] = useAlertPrefs();
  const options = Array.from({ length: MAX_LEAD_DAYS + 1 }, (_, i) => i);
  const label = (n: number) =>
    n === 0
      ? t("On the day it's due")
      : n === 1
        ? t("1 day before")
        : t("{n} days before", { n });
  return (
    <section className="card">
      <h2>{t("Deadline alerts")}</h2>
      <p className="card-intro">
        {t(
          "Get a notification when an open task is nearly due. A task with a time alerts once before that time and once when it arrives. A task with only a date alerts once a day. Overdue tasks are included.",
        )}
      </p>
      <div className="settings-row">
        <span className="settings-label">{t("Alerts")}</span>
        <Switch
          checked={prefs.enabled}
          onCheckedChange={(enabled) => setPrefs({ enabled })}
          aria-label={t("Deadline alerts")}
        />
      </div>
      <div className="settings-row">
        <span className="settings-label">{t("Timed tasks")}</span>
        <Select
          value={String(prefs.leadMinutes)}
          onValueChange={(v) => setPrefs({ leadMinutes: Number(v) })}
          disabled={!prefs.enabled}
        >
          <SelectTrigger
            className="w-48"
            aria-label={t("How long before a task's time to alert")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEAD_MINUTE_OPTIONS.map((m) => (
              <SelectItem key={m} value={String(m)}>
                {leadMinutesLabel(m)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="settings-row">
        <span className="settings-label">{t("Date only")}</span>
        <Select
          value={String(prefs.leadDays)}
          onValueChange={(v) => setPrefs({ leadDays: Number(v) })}
          disabled={!prefs.enabled}
        >
          <SelectTrigger
            className="w-48"
            aria-label={t("When to start alerting")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {label(n)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}

function UpdatesCard() {
  const s = useUpdateState();
  const busy = s.kind === "checking" || s.kind === "downloading";
  return (
    <section className="card">
      <h2>{t("Updates")}</h2>
      <p className="card-intro">
        {t(
          "Qorvii checks for a new version when it opens. Nothing is downloaded until you choose Install.",
        )}
      </p>
      <div className="settings-row">
        {s.kind === "available" ? (
          <>
            <span className="settings-label">
              {t("Qorvii {version} is ready to install.", {
                version: s.version,
              })}
            </span>
            <button className="btn" onClick={() => void installUpdate()}>
              {t("Install and restart")}
            </button>
          </>
        ) : s.kind === "downloading" ? (
          <span className="settings-label" role="status">
            {s.percent === null
              ? t("Downloading Qorvii {version}…", { version: s.version })
              : t("Downloading Qorvii {version}… {percent}%", {
                  version: s.version,
                  percent: s.percent,
                })}
          </span>
        ) : (
          <>
            <span className="settings-label muted" role="status">
              {s.kind === "checking"
                ? t("Checking…")
                : s.kind === "latest"
                  ? t("You have the latest version.")
                  : ""}
            </span>
            <button
              className="btn"
              onClick={() => void checkForUpdate()}
              disabled={busy}
            >
              {t("Check for updates")}
            </button>
          </>
        )}
      </div>
      {s.kind === "available" && s.notes && <p className="muted">{s.notes}</p>}
      {s.kind === "error" && (
        <p className="form-error" role="alert">
          {t("The update didn't work: {message}", { message: s.message })}
        </p>
      )}
    </section>
  );
}
