import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { useAppInfo, useMcpStatus } from "../lib/queries";
import { toast } from "../lib/toast";

type Target = "claude-code" | "json";

const TARGETS: { value: Target; label: string }[] = [
  { value: "claude-code", label: "Claude Code" },
  { value: "json", label: "Claude Desktop, Cursor" },
];

const isWindows = navigator.userAgent.includes("Windows");

/** A path as one shell word: left alone if it is plain, else quoted. */
function shellWord(s: string) {
  if (/^[\w./:@+\\-]+$/.test(s)) return s;
  return isWindows ? `"${s}"` : `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * How to let an AI tool use Qorvii: the app's own program started with
 * `--mcp`, which the tool runs itself and talks to over stdin/stdout.
 */
export function AiToolsCard() {
  const info = useAppInfo();
  const connected = useMcpStatus().data;
  const [target, setTarget] = useState<Target>("claude-code");
  const [readOnly, setReadOnly] = useState(false);
  const exe = info.data?.exe_path;

  const args = ["--mcp", ...(readOnly ? ["--read-only"] : [])];
  const snippet = !exe
    ? ""
    : target === "claude-code"
      ? `claude mcp add -s user qorvii --${[shellWord(exe), ...args].join(" ")}`
      : JSON.stringify({ mcpServers: { qorvii: { command: exe, args } } }, null, 2);

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      toast("Copied");
    } catch {
      toast("Couldn't copy. Select the text and copy it.", { error: true });
    }
  }

  return (
    <section className="card">
      <h2>AI tools</h2>
      <p className="card-intro">
        Let Claude Code, Claude Desktop, Cursor or any tool that supports MCP read your notes and tasks, and add notes,
        diagrams and tasks. It runs on this computer; the tool starts it when it needs it and nothing is uploaded.
      </p>
      {connected && (
        <p className="ai-hint" role="status">
          {connected.length === 0
            ? "No AI tool is connected right now."
            : `${connected.length === 1 ? "1 AI tool is" : `${connected.length} AI tools are`} connected now${connected.every((c) => c.read_only) ? ", read only" : ""}.`}
        </p>
      )}
      <div className="settings-row">
        <div className="segmented" role="radiogroup" aria-label="AI tool">
          {TARGETS.map((t) => (
            <button
              key={t.value}
              role="radio"
              aria-checked={target === t.value}
              className={target === t.value ? "active" : ""}
              onClick={() => setTarget(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="settings-switch">
          <Switch checked={readOnly} onCheckedChange={setReadOnly} aria-label="Read only" />
          Read only
        </label>
      </div>
      <pre className="ai-snippet" tabIndex={0} aria-label="Setup text">
        {snippet || "Loading…"}
      </pre>
      <div className="settings-row">
        <button className="btn" onClick={copy} disabled={!snippet}>
          Copy
        </button>
        <span className="muted ai-hint">
          {target === "claude-code"
            ? "Run it in a terminal, then start a new Claude Code session."
            : "Add it to the tool's MCP settings, then restart the tool."}
        </span>
      </div>
      <p className="muted ai-hint">
        {readOnly
          ? "Read only: the tool can look, but can't add or change anything."
          : "The tool can add notes, diagrams and tasks, and edit them. It can't delete anything."}{" "}
        If you move or update Qorvii, copy this again, because it points at this copy of the app.
      </p>
    </section>
  );
}
