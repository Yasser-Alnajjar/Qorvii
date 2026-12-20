import type { Task } from "../../lib/api";
import { formatDueAt } from "../../lib/dates";
import { isLate } from "../../lib/deadlines";
import { PRIORITY_LABELS, STATUS_LABELS } from "../../lib/tasks";
import { t, locale } from "../../i18n";

function formatDue(due: string, today: string, time: string | null) {
  if (time) return formatDueAt(due, time);
  if (due === today) return t("Today");
  const d = new Date(`${due}T00:00:00`);
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

/** One number tile, as Home and a workspace's Overview show them. */
export function Stat({ label, value, note, warn }: { label: string; value: number; note?: string; warn?: boolean }) {
  return (
    <div className="home-stat">
      <dt>{label}</dt>
      <dd>{value.toLocaleString()}</dd>
      {note && <span className={warn ? "home-stat-note warn" : "home-stat-note"}>{note}</span>}
    </div>
  );
}

/** A read-only task line: status, title, priority and due date. */
export function TaskLine({ task: t, today, wsColor }: { task: Task; today: string; wsColor?: string | null }) {
  const late = isLate(t);
  return (
    <li className="home-row static">
      <span className={`home-task-dot ${t.status}`} title={STATUS_LABELS[t.status]} />
      <span className="home-row-main ellipsis">{t.title}</span>
      <span className="home-row-meta">
        {wsColor !== undefined && wsColor !== null && <span className="ws-dot" style={{ background: wsColor }} />}
        <span className={`home-pri p${t.priority}`}>{PRIORITY_LABELS[t.priority]}</span>
        {t.due && <span className={late ? "home-due late" : "home-due"}>{formatDue(t.due, today, t.due_time)}</span>}
      </span>
    </li>
  );
}
