import { useState, type KeyboardEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Settings } from "../lib/api";
import { queryKeys, useAppInfo } from "../lib/queries";
import { isMac } from "../lib/search";
import { toast } from "../lib/toast";
import { activeTheme, useThemePref, useThemes, type ThemePref } from "../app/theme";
import { LEAD_MINUTE_OPTIONS, leadMinutesLabel, MAX_LEAD_DAYS, useAlertPrefs } from "../lib/deadlines";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IgnoreEditor } from "../components/IgnoreEditor";
import { AiToolsCard } from "../components/AiToolsCard";
import { startTour } from "../lib/tour";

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
  if (!s) return "Off";
  const parts = s.split("+");
  if (!isMac) return parts.map((p) => (/^(CommandOrControl|CmdOrCtrl)$/i.test(p) ? "Ctrl" : p)).join("+");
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
  else if (["Comma", "Period", "Slash", "Semicolon", "Quote", "BracketLeft", "BracketRight", "Backquote", "Minus", "Equal"].includes(code))
    key = e.key.length === 1 ? e.key : null;
  if (!key) return null;
  const mods: string[] = [];
  if (isMac ? e.metaKey : e.ctrlKey) mods.push("CommandOrControl");
  if (isMac && e.ctrlKey) mods.push("Control");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  return mods.length ? [...mods, key].join("+") : null;
}

export function SettingsPage() {
  const settings = useSettings();
  const info = useAppInfo();

  return (
    <>
      <header className="page-header">
        <h1>Settings</h1>
        <p>Saved on this computer only.</p>
      </header>
      <div className="page-body folder-body settings-body">
        <Appearance />
        <DeadlineAlerts />
        {settings.isError ? (
          <p className="form-error">{settings.error.message}</p>
        ) : settings.data ? (
          <>
            <ShortcutCard current={settings.data.global_shortcut} />
            <NumberCard
              title="Missing files"
              intro="When a file disappears, Qorvii keeps its workspace, tags and notes for a while in case it comes back, such as an unplugged disk or a sync that hasn't finished."
              label="Keep for"
              unit="days"
              value={settings.data.missing_days}
              min={1}
              max={3650}
              toPatch={(n) => ({ missing_days: n })}
            />
            <NumberCard
              title="Scripts"
              intro="A run that goes on longer than this is stopped, along with anything it started. 0 means no limit."
              label="Stop after"
              unit="minutes"
              value={Math.round(settings.data.script_timeout_secs / 60)}
              min={0}
              max={7 * 24 * 60}
              toPatch={(n) => ({ script_timeout_secs: n * 60 })}
            />
          </>
        ) : null}
        <AiToolsCard />
        <section className="card">
          <h2>Organize</h2>
          <p className="card-intro">
            Rules give files a workspace and a category when Organize plans where they go.
          </p>
          <Link className="btn" to="/rules">
            Edit rules
          </Link>
        </section>
        <IgnoreEditor />
        <section className="card">
          <h2>Getting started</h2>
          <p className="card-intro">
            A short tour of the window, step by step: adding a folder, workspaces, search, tasks and notes.
          </p>
          <button className="btn" onClick={startTour}>
            Replay the tour
          </button>
        </section>
        {info.data && (
          <p className="muted settings-about">
            Qorvii {info.data.version} · schema {info.data.schema_version} ·{" "}
            <span className="mono">{info.data.db_path}</span>
          </p>
        )}
      </div>
    </>
  );
}

const THEMES: { value: ThemePref; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
];

function Appearance() {
  const [theme, setTheme] = useThemePref();
  const current = activeTheme(useThemes());
  return (
    <section className="card">
      <h2>Appearance</h2>
      <div className="settings-row">
        <span className="settings-label">Mode</span>
        <div className="segmented" role="radiogroup" aria-label="Mode">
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
        <span className="settings-label">Theme</span>
        <span className="theme-chip">
          {[current.colors.bg, current.colors.side, current.colors.accent].map((c) => (
            <i key={c} style={{ background: c }} />
          ))}
          {current.name}
        </span>
        <Link className="btn" to="/settings/theme">
          Choose or edit themes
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
        onSuccess: (r) => toast(r.global_shortcut ? `Search opens with ${shortcutLabel(r.global_shortcut)}` : "Shortcut turned off"),
      },
    );

  return (
    <section className="card">
      <h2>Search shortcut</h2>
      <p className="card-intro">
        Opens Qorvii with search ready from any app. Inside Qorvii, {isMac ? "⌘K" : "Ctrl+K"} always works.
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
          aria-label="Search shortcut. Click, then press the keys."
        >
          {recording ? "Press the keys…" : <kbd>{shortcutLabel(current)}</kbd>}
        </button>
        {current !== DEFAULT_SHORTCUT && (
          <button className="btn" onClick={() => set(DEFAULT_SHORTCUT)} disabled={save.isPending}>
            Use {shortcutLabel(DEFAULT_SHORTCUT)}
          </button>
        )}
        {current && (
          <button className="btn" onClick={() => set("")} disabled={save.isPending}>
            Turn off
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
  const valid = text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max;

  function commit() {
    if (draft === null) return;
    if (!valid || n === value) {
      setDraft(null);
      return;
    }
    save.mutate(toPatch(n), {
      onSuccess: () => {
        setDraft(null);
        toast(`${title}: saved`);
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
          Use a whole number from {min} to {max}.
        </p>
      )}
      {save.error && <p className="form-error">{save.error.message}</p>}
    </section>
  );
}

function DeadlineAlerts() {
  const [prefs, setPrefs] = useAlertPrefs();
  const options = Array.from({ length: MAX_LEAD_DAYS + 1 }, (_, i) => i);
  const label = (n: number) => (n === 0 ? "On the day it's due" : n === 1 ? "1 day before" : `${n} days before`);
  return (
    <section className="card">
      <h2>Deadline alerts</h2>
      <p className="card-intro">
        Get a notification when an open task is nearly due. A task with a time alerts once before that time and once when it arrives. A task with only a date alerts once a day. Overdue tasks are included.
      </p>
      <div className="settings-row">
        <span className="settings-label">Alerts</span>
        <Switch
          checked={prefs.enabled}
          onCheckedChange={(enabled) => setPrefs({ enabled })}
          aria-label="Deadline alerts"
        />
      </div>
      <div className="settings-row">
        <span className="settings-label">Timed tasks</span>
        <Select
          value={String(prefs.leadMinutes)}
          onValueChange={(v) => setPrefs({ leadMinutes: Number(v) })}
          disabled={!prefs.enabled}
        >
          <SelectTrigger className="w-48" aria-label="How long before a task's time to alert">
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
        <span className="settings-label">Date only</span>
        <Select
          value={String(prefs.leadDays)}
          onValueChange={(v) => setPrefs({ leadDays: Number(v) })}
          disabled={!prefs.enabled}
        >
          <SelectTrigger className="w-48" aria-label="When to start alerting">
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
