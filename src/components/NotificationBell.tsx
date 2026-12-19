import { useState } from "react";
import { useNavigate } from "react-router";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { BellIcon, CheckIcon, CodeIcon, RefreshIcon, SparkleIcon, TasksIcon, XIcon } from "./icons";
import {
  clearNotifications,
  markAllRead,
  markRead,
  removeNotification,
  useNotifications,
  type AppNotification,
  type NotificationKind,
} from "../lib/notifications";
import { timeAgoMs } from "../lib/format";

import { t } from "../i18n";

const kindIcon: Record<NotificationKind, typeof BellIcon> = {
  deadline: TasksIcon,
  script: CodeIcon,
  sync: RefreshIcon,
  update: SparkleIcon,
  error: XIcon,
};

/** The bell in the sidebar: what the app told you, newest first. */
export function NotificationBell() {
  const items = useNotifications();
  const unread = items.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const openItem = (n: AppNotification) => {
    markRead(n.id);
    if (n.link) {
      setOpen(false);
      void navigate(n.link);
    }
  };

  const label = unread
    ? t("Notifications ({n} unread)", { n: unread })
    : t("Notifications");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="history-btn bell-btn" aria-label={label} title={label}>
          <BellIcon size={16} />
          {unread > 0 && <span className="bell-badge">{unread > 9 ? "9+" : unread}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="notif-panel" align="start">
        <header className="notif-head">
          <strong>{t("Notifications")}</strong>
          {items.length > 0 && (
            <div className="notif-actions">
              <button onClick={markAllRead} disabled={!unread} title={t("Mark all as read")}>
                <CheckIcon size={13} />
                {t("Mark all as read")}
              </button>
              <button onClick={clearNotifications} title={t("Clear all")}>
                {t("Clear all")}
              </button>
            </div>
          )}
        </header>
        {items.length === 0 ? (
          <p className="notif-empty">{t("No notifications yet")}</p>
        ) : (
          <ul className="notif-list">
            {items.map((n) => {
              const Icon = kindIcon[n.kind];
              return (
                <li key={n.id} className={n.read ? "notif-item" : "notif-item unread"}>
                  <button className="notif-main" onClick={() => openItem(n)}>
                    <span className={`notif-icon ${n.kind}`}>
                      <Icon size={14} />
                    </span>
                    <span className="notif-text">
                      <span className="notif-title">{n.title}</span>
                      {n.body && <span className="notif-body">{n.body}</span>}
                      <span className="notif-time">{timeAgoMs(n.at)}</span>
                    </span>
                  </button>
                  <button
                    className="notif-remove"
                    onClick={() => removeNotification(n.id)}
                    aria-label={t("Remove")}
                    title={t("Remove")}
                  >
                    <XIcon size={12} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
